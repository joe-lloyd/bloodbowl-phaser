import type { RivalChoice } from "../boundary/rustHost";
import { nextComputerPregameCommand } from "../game/inducements/computerPurchases";
import { pairIds } from "../game/seating";
import type { HeadlessCommand } from "../headless/protocol";
import { otherCoachTarget } from "../network/otherCoachTarget";
import { GameEventNames } from "../types/events";
import type { HostEventBus } from "./HostEventBus";
import { ownsDecision } from "./ownership";
import { RivalClient } from "./RivalClient";
import type { RustMatch } from "./RustMatch";
import { executeOn } from "./RustGameService";

const READ_THE_DICE_MS = 450;
const NEXT_ACTION_MS = 150;
const IDLE_MS = 200;

const PAUSES: Partial<Record<HeadlessCommand["type"], number>> = {
  "place-player": 15,
  "remove-player": 15,
  "end-activation": 0,
  "choose-block-result": READ_THE_DICE_MS,
  "team-reroll-block": READ_THE_DICE_MS,
  "keep-block-dice": READ_THE_DICE_MS,
  "pro-reroll-block": READ_THE_DICE_MS,
  "brawler-reroll-block": READ_THE_DICE_MS,
  "veteran-reroll-block": READ_THE_DICE_MS,
  "use-reroll": READ_THE_DICE_MS,
};

function whenWatched(): Promise<void> {
  if (!document.hidden) return Promise.resolve();
  return new Promise((resolve) => {
    const onShow = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", onShow);
      resolve();
    };
    document.addEventListener("visibilitychange", onShow);
  });
}

const passed = (ms: number, since: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, Math.max(0, ms - (Date.now() - since)));
  });

export class ComputerSide {
  private readonly match: RustMatch;
  private readonly eventBus: HostEventBus;
  private readonly humanTeamId: string;
  private readonly rival: RivalClient;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private thinking = false;
  private closed = false;

  constructor(options: {
    match: RustMatch;
    eventBus: HostEventBus;
    humanTeamId: string;
    level: string;
  }) {
    const { match, eventBus, humanTeamId, level } = options;
    this.match = match;
    this.eventBus = eventBus;
    this.humanTeamId = humanTeamId;
    const seed = Math.floor(Math.random() * 2 ** 31);
    this.rival = new RivalClient({ opening: match.opening, level, seed });
    match.host.onDeed(this.rival.follow);
    this.arm(0);
  }

  isThinking(): boolean {
    return this.thinking;
  }

  owner(): string | undefined {
    const { mirror, teams } = this.match;
    return teams.find(({ id }) => id !== this.humanTeamId && ownsDecision(mirror, id))?.id;
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
    this.rival.close();
  }

  private arm(ms: number): void {
    if (this.closed) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(this.turn, ms);
  }

  private readonly turn = (): void => {
    void this.think().then((acted) => {
      this.arm(acted ? 0 : IDLE_MS);
    });
  };

  private mayAct(): boolean {
    return !this.closed && this.owner() !== undefined;
  }

  private async think(): Promise<boolean> {
    await this.match.host.caughtUp();
    if (!this.mayAct()) return false;
    this.thinking = true;
    try {
      return this.shop() ?? (await this.act());
    } catch (error) {
      console.error("[Computer] coach failed:", error);
      return false;
    } finally {
      this.thinking = false;
    }
  }

  private shop(): boolean | null {
    const { mirror } = this.match;
    const pregame = mirror.state.pregameInducements;
    if (!pregame || pregame.complete || mirror.pending) return null;
    const teamId = this.owner();
    if (!teamId) return false;
    const ids = pairIds(mirror.service.getSeating());
    const command = nextComputerPregameCommand(pregame, teamId, ids);
    return command ? this.run(command) : false;
  }

  private run(command: HeadlessCommand): boolean {
    const { host, mirror } = this.match;
    const { ok, reason } = executeOn(host, mirror, command);
    if (!ok) console.warn(`[Computer] ${command.type} refused: ${String(reason)}`);
    return ok;
  }

  private stillSince(): Promise<number> {
    const held = this.match.mirror.pending?.type === "follow-up";
    return whenWatched()
      .then(() => this.match.host.settled(held))
      .then(() => Date.now());
  }

  private async act(): Promise<boolean> {
    const still = this.stillSince();
    const chosen = await this.choose();
    return chosen ? this.play(chosen, still) : false;
  }

  private async choose(): Promise<RivalChoice | null> {
    const { host } = this.match;
    const first = await this.rival.choose(host.checksum());
    if (first !== "lost") return first;
    this.rival.resync(host.onlineState());
    const again = await this.rival.choose(host.checksum());
    return again === "lost" ? null : again;
  }

  private async play({ commands, teamId }: RivalChoice, first: Promise<number>): Promise<boolean> {
    let still = first;
    for (const command of commands) {
      await passed(PAUSES[command.type] ?? NEXT_ACTION_MS, await still);
      if (this.closed || this.owner() !== teamId) return false;
      this.showIntent(command);
      if (!this.run(command)) return true;
      this.rival.accepted();
      if (command.type === "move") this.tellResolved(command.playerId);
      await this.match.host.caughtUp();
      still = this.stillSince();
    }
    return true;
  }

  private tellResolved(playerId: string): void {
    this.eventBus.emit(GameEventNames.UI_OtherCoachMoveResolved, { playerId });
  }

  private showIntent(command: HeadlessCommand): void {
    const { eventBus } = this;
    const playerById = (id: string) => this.match.mirror.playerById(id);
    if (command.type === "declare-action")
      eventBus.emit(GameEventNames.RemoteSelectionChanged, { playerId: command.playerId });
    else if (command.type === "end-activation" || command.type === "end-turn")
      eventBus.emit(GameEventNames.RemoteSelectionChanged, { playerId: null });
    const target = otherCoachTarget(command, playerById);
    if (target) eventBus.emit(GameEventNames.UI_ShowOtherCoachTarget, target);
    if (command.type !== "move") return;
    const player = playerById(command.playerId);
    if (!player?.gridPosition) return;
    eventBus.emit(GameEventNames.UI_ShowOtherCoachMove, {
      from: { ...player.gridPosition },
      path: command.path,
      ma: player.stats.MA,
    });
  }
}
