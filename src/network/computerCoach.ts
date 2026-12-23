import { kickoffTurnOf } from "../game/kickoff/kickRecord";
import { isViteDev } from "../boundary/viteMode";
import { otherCoachTarget } from "./otherCoachTarget";
import { nextComputerPregameCommand } from "../game/inducements/computerPurchases";
import { whenEngineQuiet } from "../game/core/GameFlowManager";
import { whenScreenSettled } from "../game/presentation/screenSettled";
import { HeadlessGame } from "../headless/HeadlessGame";
import {
  type CommandResponse,
  type HeadlessCommand,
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
import { alongRoute, runRouted, ThinkAhead, type Thought } from "./thinkAhead";
import { pairIds } from "../game/seating";

const DECLARE_ACTION = "declare-action";

const carriesPlans = (coach: Coach): coach is Coach & Required<Pick<Coach, "carryPlan">> =>
  coach.carryPlan !== undefined;

const candidateKey = ({ commands }: Candidate) => JSON.stringify(commands);
const END_ACTIVATION = "end-activation";

export interface ComputerCoachOptions {
  game: HeadlessGame;
  eventBus: IEventBus;
  computerTeamId: string;
  hostTeamId?: string;
  mayAct(): boolean;
  run(command: HeadlessCommand): Promise<CommandResponse>;
  coach?: Coach & { close?(): void };
  pace?: number;
  seed?: number;
}

const READ_THE_DICE_MS = 450;
const NEXT_ACTION_MS = 150;

const PAUSES: Partial<Record<HeadlessCommand["type"], number>> = {
  "place-player": 15,
  "remove-player": 15,
  [END_ACTIVATION]: 0,
  "choose-block-result": READ_THE_DICE_MS,
  "team-reroll-block": READ_THE_DICE_MS,
  "keep-block-dice": READ_THE_DICE_MS,
  "pro-reroll-block": READ_THE_DICE_MS,
  "brawler-reroll-block": READ_THE_DICE_MS,
  "veteran-reroll-block": READ_THE_DICE_MS,
  "use-reroll": READ_THE_DICE_MS,
};

const pause = ({ type }: HeadlessCommand): number => PAUSES[type] ?? NEXT_ACTION_MS;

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
  private readonly ahead: ThinkAhead | null;
  private readonly options: ComputerCoachOptions;

  constructor(options: ComputerCoachOptions) {
    this.options = options;
    this.coach = options.coach ?? plannerCoach;
    this.pace = options.pace ?? 1;
    this.rng = createCoachRng(options.seed ?? Math.floor(Math.random() * 2 ** 31));
    this.ahead = this.thinkAhead();
  }

  private thinkAhead(): ThinkAhead | null {
    const { computerTeamId, hostTeamId } = this.options;
    const { coach } = this;
    if (!carriesPlans(coach) || hostTeamId === undefined) return null;
    return new ThinkAhead({
      owns: (game) => computerOwnsDecision(game, computerTeamId, hostTeamId),
      decide: (game) => this.decide(game),
      carryPlan: (from) => coach.carryPlan(from),
    });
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
    this.ahead?.stop();
    this.coach.close?.();
  }

  private beat(ms: number, stillSince: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms * this.pace - (Date.now() - stillSince))));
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

  private async choose(): Promise<Thought | null> {
    const { game } = this.options;
    const thought = (await this.ahead?.take(game)) ?? (await this.decideHere());
    if (thought) logChoice(game.snapshot(), thought.candidate.label, thought.note);
    return thought;
  }

  private async decideHere(): Promise<Thought | null> {
    const { game } = this.options;
    const thought = await this.decide(game);
    if (thought && this.refused.size === 0) this.ahead?.follow(game, thought);
    return thought;
  }

  private async decide(game: HeadlessGame): Promise<Thought | null> {
    const snapshot = game.snapshot();
    const seating = game.ctx.gameService.getSeating();
    const kicking = seating.kind === "pair" ? kickingTeamOf(snapshot, ...pairIds(seating)) : null;
    const point = await enumerateDecision(game, kicking);
    if (point.teamId !== this.options.computerTeamId) return null;
    const candidates = point.candidates.filter((option) => !this.refused.has(candidateKey(option)));
    const [first] = candidates;
    if (!first) return null;
    const { index, note, path } = await this.coach.choose({ game, snapshot, point: { ...point, candidates }, rng: this.rng });
    const candidate = candidates[index] ?? first;
    return { candidate, route: candidates[index] ? path : undefined, note };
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

  private async execute({ candidate, route }: Thought, stillSince: Promise<number>): Promise<boolean> {
    let still = stillSince;
    for (const command of candidate.commands) {
      await whenWatched();
      await this.beat(pause(command), await still);
      if (!this.mayAct()) return false;
      this.showIntent(alongRoute(command, route));
      const response = await runRouted((routed) => this.options.run(routed), command, route);
      if (!response.ok) {
        console.warn(`[Computer] ${command.type} refused: ${String(response.reason)}`);
        this.refused.add(candidateKey(candidate));
        this.ahead?.stop();
        break;
      }
      this.refused.clear();
      this.moveResolved(command);
      still = this.stillSince();
    }
    return true;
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
