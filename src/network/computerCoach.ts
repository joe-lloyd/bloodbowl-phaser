import { kickoffTurnOf } from "../game/kickoff/kickRecord";
import { isViteDev } from "../boundary/viteMode";
import { isCommandOf } from "./commandKinds";
import { otherCoachTarget } from "./otherCoachTarget";
import { nextComputerPregameCommand } from "../game/inducements/computerPurchases";
import { whenEngineQuiet } from "../game/core/GameFlowManager";
import { whenScreenSettled } from "../game/presentation/screenSettled";
import { HeadlessGame } from "../headless/HeadlessGame";
import {
  type CommandResponse,
  type HeadlessCommand,
  type MoveStep,
} from "../headless/protocol";
import { type GameSnapshot } from "../headless/serialization";
import { type IEventBus } from "../services/EventBus";
import { type Coach } from "../simulation/coach";
import { plannerCoach } from "../simulation/ai/planner";
import { type Candidate, enumerateDecision } from "../simulation/candidates";
import { createCoachRng } from "../simulation/rng";
import { isTurnRunning } from "../game/kickoff/kickoffTurn";
import { GameEventNames } from "../types/events";
import { GamePhase, type GameState, SubPhase } from "../types/GameState";
import { decisionOwner, gateContextOf } from "./OwnershipGate";
import { pairIds } from "../game/seating";

const DECLARE_ACTION = "declare-action";

interface Chosen {
  candidate: Candidate;
  route: MoveStep[] | undefined;
}

const alongRoute = (command: HeadlessCommand, route: MoveStep[] | undefined): HeadlessCommand =>
  command.type === "move" && route ? { ...command, path: route } : command;

const candidateKey = ({ commands }: Candidate) => JSON.stringify(commands);
const END_ACTIVATION = "end-activation";

export interface ComputerCoachOptions {
  game: HeadlessGame;
  eventBus: IEventBus;
  computerTeamId: string;
  mayAct(): boolean;
  run(command: HeadlessCommand): Promise<CommandResponse>;
  coach?: Coach & { close?(): void };
  pace?: number;
  seed?: number;
}

function pause(command: HeadlessCommand): number {
  if (!isCommandOf(command, ["place-player", "remove-player", "confirm-setup", DECLARE_ACTION, "move", END_ACTIVATION, "end-turn"])) return 550;
  switch (command.type) {
    case "place-player":
    case "remove-player":
      return 40;
    case "confirm-setup":
      return 400;
    case DECLARE_ACTION:
      return 700;
    case "move":
      return 320;
    case END_ACTIVATION:
      return 250;
    case "end-turn":
      return 600;
  }
}

function whenWatched(): Promise<void> {
  if (typeof document === "undefined" || !document.hidden)
    return Promise.resolve();
  return new Promise((resolve) => {
    const onShow = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", onShow);
      resolve();
    };
    document.addEventListener("visibilitychange", onShow);
  });
}

function kickingTeamOf(
  snapshot: GameSnapshot,
  team1Id: string,
  team2Id: string
): string | null {
  if (snapshot.phase !== GamePhase.KICKOFF) return null;
  return snapshot.activeTeamId === team1Id ? team2Id : team1Id;
}

function logChoice(
  snapshot: GameSnapshot,
  label: string,
  note: string | undefined
): void {
  if (!isViteDev()) return;
  const log = (globalThis.__computerLog ??= []);
  log.push(
    `${String(snapshot.turn.turnNumber)} ${label}${note ? ` | ${note}` : ""}`
  );
}

function ownsSetup(state: GameState, teamId: string): boolean {
  return (
    state.activeTeamId === teamId &&
    (!state.setup?.confirmedTeamIds.includes(teamId) ||
      state.setup.swarming?.teams[teamId] !== undefined) &&
    (state.subPhase === SubPhase.SETUP_KICKING ||
      state.subPhase === SubPhase.SETUP_RECEIVING)
  );
}

function ownsKickoff(state: GameState, teamId: string): boolean {
  return state.activeTeamId !== null && state.activeTeamId !== teamId && !state.kick;
}

export function computerOwnsDecision(
  game: HeadlessGame,
  teamId: string,
  hostTeamId: string
): boolean {
  const pending = game.pendingDecision();
  const active = game.ctx.gameService.getActiveTeamId();
  if (pending)
    return decisionOwner(pending, gateContextOf(game, hostTeamId)) === teamId;
  const state = game.ctx.gameService.getState();
  if (state.pregameInducements && !state.pregameInducements.complete)
    return state.pregameInducements.offer?.confirmed[teamId] !== true;
  if (state.phase === GamePhase.SETUP) return ownsSetup(state, teamId);
  if (state.phase === GamePhase.KICKOFF && !kickoffTurnOf(state)) return ownsKickoff(state, teamId);
  return isTurnRunning(state) && active === teamId;
}

declare global {
  var __computerLog: string[] | undefined;
}

class ComputerCoach {
  private thinking = false;
  private closed = false;
  private started = false;
  private woken = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly coach: Coach & { close?(): void };
  private readonly pace: number;
  private readonly rng: ReturnType<typeof createCoachRng>;
  private readonly refused = new Set<string>();
  private readonly options: ComputerCoachOptions;

  constructor(options: ComputerCoachOptions) {
    this.options = options;
    this.coach = options.coach ?? plannerCoach;
    this.pace = options.pace ?? 1;
    this.rng = createCoachRng(options.seed ?? Math.floor(Math.random() * 2 ** 31));
  }

  readonly start = (): void => {
    if (this.closed) return;
    this.started = true;
    clearTimeout(this.timer);
    this.woken = false;
    void this.think().then((acted) => {
      this.arm(acted || this.woken ? 0 : Math.max(5, 200 * this.pace));
    });
  };

  wake(): void {
    if (this.closed || !this.started) return;
    this.woken = true;
    if (!this.thinking) this.arm(0);
  }

  private arm(ms: number): void {
    if (this.closed) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(this.start, ms);
  }

  isThinking(): boolean {
    return this.thinking;
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
    this.coach.close?.();
  }

  private beat(ms: number, stillSince: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms * this.pace - (Date.now() - stillSince)));
  }

  private stillSince(): Promise<number> {
    return whenWatched()
      .then(() => whenScreenSettled(this.options.eventBus, this.sprites()))
      .then(() => Date.now());
  }

  private sprites(): "moving" | "held" {
    return this.options.game.pendingDecision()?.type === "follow-up" ? "held" : "moving";
  }

  private mayAct(): boolean {
    return !this.closed && this.options.mayAct();
  }

  private async thinkPregame(): Promise<boolean | null> {
    const { game, computerTeamId } = this.options;
    const pregame = game.ctx.gameService.getState().pregameInducements;
    if (!pregame || pregame.complete || game.pendingDecision()) return null;
    const command = nextComputerPregameCommand(pregame, computerTeamId, pairIds(game.ctx.gameService.getSeating()));
    if (!command) return false;
    const result = await this.options.run(command);
    return result.ok;
  }

  private async choose(): Promise<Chosen | null> {
    const { game, computerTeamId } = this.options;
    const snapshot = game.snapshot();
    const seating = game.ctx.gameService.getSeating();
    const kicking = seating.kind === "pair" ? kickingTeamOf(snapshot, ...pairIds(seating)) : null;
    const point = await enumerateDecision(game, kicking);
    if (point.teamId !== computerTeamId) return null;
    const candidates = point.candidates.filter((option) => !this.refused.has(candidateKey(option)));
    const [first] = candidates;
    if (!first) return null;
    const { index, note, path } = await this.coach.choose({ game, snapshot, point: { ...point, candidates }, rng: this.rng });
    const candidate = candidates[index] ?? first;
    logChoice(snapshot, candidate.label, note);
    return { candidate, route: candidates[index] ? path : undefined };
  }

  private async think(): Promise<boolean> {
    if (this.thinking || !this.mayAct()) return false;
    this.thinking = true;
    try {
      await whenEngineQuiet();
      if (!this.mayAct()) return false;
      const pregameActed = await this.thinkPregame();
      if (pregameActed !== null) return pregameActed;
      const still = this.stillSince();
      const chosen = await this.choose();
      return chosen ? await this.execute(chosen, still) : false;
    } catch (error) {
      console.error("[Computer] coach failed:", error);
      return false;
    } finally {
      this.thinking = false;
    }
  }

  private async execute({ candidate, route }: Chosen, stillSince: Promise<number>): Promise<boolean> {
    let still = stillSince;
    for (const command of candidate.commands) {
      await whenWatched();
      await this.beat(pause(command), await still);
      if (!this.mayAct()) return false;
      const routed = alongRoute(command, route);
      this.showIntent(routed);
      const response = await this.runRouted(routed, command);
      if (!response.ok) {
        console.warn(`[Computer] ${command.type} refused: ${String(response.reason)}`);
        this.refused.add(candidateKey(candidate));
        break;
      }
      this.refused.clear();
      this.moveResolved(command);
      still = this.stillSince();
    }
    return true;
  }

  private async runRouted(routed: HeadlessCommand, command: HeadlessCommand): Promise<CommandResponse> {
    const response = await this.options.run(routed);
    return response.ok || routed === command ? response : this.options.run(command);
  }

  private moveResolved(command: HeadlessCommand): void {
    if (command.type === "move") this.options.eventBus.emit(GameEventNames.UI_OtherCoachMoveResolved, { playerId: command.playerId });
  }

  private showIntent(command: HeadlessCommand): void {
    const { eventBus, game } = this.options;
    if (command.type === DECLARE_ACTION) eventBus.emit(GameEventNames.RemoteSelectionChanged, { playerId: command.playerId });
    if (command.type === END_ACTIVATION || command.type === "end-turn") eventBus.emit(GameEventNames.RemoteSelectionChanged, { playerId: null });
    const target = otherCoachTarget(command, (id) => game.ctx.gameService.getPlayerById(id));
    if (target) eventBus.emit(GameEventNames.UI_ShowOtherCoachTarget, target);
    if (command.type !== "move") return;
    const player = game.ctx.gameService.getPlayerById(command.playerId);
    if (player?.gridPosition) eventBus.emit(GameEventNames.UI_ShowOtherCoachMove, { from: { ...player.gridPosition }, path: command.path, ma: player.stats.MA });
  }
}

export function createComputerCoach(options: ComputerCoachOptions) {
  return new ComputerCoach(options);
}
