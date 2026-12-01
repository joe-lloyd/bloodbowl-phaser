import { kickoffTurnOf } from "../../../src/game/kickoff/kickRecord";
import { seatOf } from "../../../src/game/seating";
import { DEFAULT_GAME_TYPE } from "../../../src/game/variants/gameTypes";
import { type HeadlessGame } from "../../../src/headless/HeadlessGame";
import { type Context, context as activationContext } from "../../../src/simulation/ai/activationContext";
import { type Activation, activations } from "../../../src/simulation/ai/activations";
import { type FieldPlayer, carrierOf, readBoard, toGoal } from "../../../src/simulation/ai/board";
import { nextTurnReach } from "../../../src/simulation/ai/latePlans";
import { availableActions, declarationIndex } from "../../../src/simulation/ai/planner";
import { BUDGETS, createSearchCoach } from "../../../src/simulation/ai/search";
import { DEFAULT_WEIGHTS, GAME_TYPE_WEIGHTS, ROSTER_WEIGHTS, type Weights } from "../../../src/simulation/ai/weights";
import { type Coach, type CoachChoice, type CoachContext } from "../../../src/simulation/coach";
import { createCoachRng } from "../../../src/simulation/rng";
import { GamePhase } from "../../../src/types/GameState";
import { GameEventNames } from "../../../src/types/gameEvents/names";
import { halfOptions, rankReceivers, readPass, shortlistHasPass } from "./analysis";
import { type RushThreat, rushOnlyThreat } from "./geometry";
import { type ChoiceKind, type Gain, type HalfEnd, type OracleResult, type RushChance, type TeamLog } from "./observations";
import { type Baseline, compare, type Root } from "./playouts";
import { declaredPlayer, kindOf, passSteps, rushSteps } from "./steps";

export interface ProbeSettings {
  samples: number;
  hard: boolean;
  seed: number;
}

interface TurnRecord {
  key: string;
  rush: Map<string, RushChance>;
  half: HalfEnd | null;
  scored: boolean;
  transferTried: boolean;
  rushOracle: boolean;
  passOracles: number;
}

interface Reading {
  context: CoachContext;
  choice: CoachChoice;
  c: Context;
  carrier: FieldPlayer;
  plans: Activation[];
  standard: ChoiceKind;
}

function weightsOf(game: HeadlessGame, teamId: string): Weights {
  const gs = game.ctx.gameService;
  const roster = seatOf(gs.getSeating(), teamId).team.rosterName;
  const type = gs.getState().gameType ?? DEFAULT_GAME_TYPE;
  return { ...DEFAULT_WEIGHTS, ...GAME_TYPE_WEIGHTS[type], ...ROSTER_WEIGHTS[roster] };
}

function isDeclaration({ game, point }: CoachContext): boolean {
  const state = game.ctx.gameService.getState();
  return (
    point.phase === GamePhase.PLAY &&
    !point.pending &&
    !state.activePlayer &&
    state.activeTeamId === point.teamId &&
    !kickoffTurnOf(state)
  );
}

function turnKey(game: HeadlessGame): string {
  const { turn } = game.ctx.gameService.getState();
  return `${turn.teamId}/${String(turn.turnNumber)}/${String(turn.isHalf2)}/${String(turn.extraTime)}`;
}

const RUSH_FLOOR = 0.5;

const RECEIVER_NOTES = ["moves to receiver", "moves to deep"] as const;

const inRange = (board: ReturnType<typeof readBoard>, player: FieldPlayer) => {
  const goal = toGoal(board, player.gridPosition);
  return goal > 0 && goal <= nextTurnReach(player);
};

class Probe implements Coach {
  readonly name: string;
  private turn: TurnRecord | null = null;
  private readonly watched = new WeakSet<HeadlessGame>();
  private readonly hard = createSearchCoach({ budget: { samples: BUDGETS.hard.samples, options: BUDGETS.hard.options } });
  private readonly rng;

  private readonly inner: Coach;
  private readonly log: TeamLog;
  private readonly settings: ProbeSettings;

  constructor(inner: Coach, log: TeamLog, settings: ProbeSettings) {
    this.inner = inner;
    this.log = log;
    this.settings = settings;
    this.name = inner.name;
    this.rng = createCoachRng(settings.seed);
  }

  async choose(context: CoachContext): Promise<CoachChoice> {
    const choice = await this.inner.choose(context);
    if (isDeclaration(context)) await this.observe(context, choice);
    return choice;
  }

  private watch(game: HeadlessGame, us: string): void {
    if (this.watched.has(game)) return;
    this.watched.add(game);
    game.ctx.eventBus.on(GameEventNames.Touchdown, ({ teamId }) => {
      if (teamId !== us || !this.turn) return;
      this.turn.scored = true;
      this.close(game, us);
    });
    game.ctx.eventBus.on(GameEventNames.TurnEnded, ({ teamId }) => {
      if (teamId === us) this.close(game, us);
    });
  }

  private close(game: HeadlessGame, us: string): void {
    const turn = this.turn;
    if (!turn) return;
    this.turn = null;
    const board = readBoard(game, us);
    for (const [id, chance] of turn.rush) {
      const player = board.ours.find((p) => p.id === id);
      chance.took = turn.scored ? null : player !== undefined && inRange(board, player);
      this.log.rushChances.push(chance);
    }
    if (!turn.half) return;
    const carrier = carrierOf(board);
    this.log.halfEnds.push({
      ...turn.half,
      scored: turn.scored,
      transferTried: turn.transferTried,
      shortBy: turn.scored || carrier?.teamId !== us ? null : toGoal(board, carrier.gridPosition),
    });
  }

  private turnRecord(game: HeadlessGame, us: string): TurnRecord {
    const key = turnKey(game);
    if (this.turn?.key !== key) {
      this.close(game, us);
      this.turn = { key, rush: new Map(), half: null, scored: false, transferTried: false, rushOracle: false, passOracles: 0 };
    }
    return this.turn;
  }

  private async observe(context: CoachContext, choice: CoachChoice): Promise<void> {
    const { game, point } = context;
    const us = point.teamId;
    this.watch(game, us);
    const turn = this.turnRecord(game, us);
    const board = readBoard(game, us);
    const available = availableActions(point.candidates);
    const w = weightsOf(game, us);
    const carrier = carrierOf(board);
    const candidate = point.candidates[choice.index];
    const standard = kindOf(candidate, carrier?.id);
    this.count(standard, choice, turn);
    if (carrier?.teamId !== us) return;
    const c = activationContext({ board, w, available });
    const plans = activations({ board, w, available });
    const reading: Reading = { context, choice, c, carrier, plans, standard };
    if (board.turnsLeft === 0 && !turn.half)
      turn.half = { half2: board.half2, ...halfOptions(c, carrier), transferTried: false, scored: false, shortBy: null };
    if (available.get(carrier.id)?.has("pass")) await this.passChance(reading, turn);
    await this.rushChances(reading, turn);
  }

  private count(standard: ChoiceKind, choice: CoachChoice, turn: TurnRecord): void {
    if (standard === "pass") this.log.standardPasses++;
    else if (standard === "handoff") this.log.standardHandoffs++;
    turn.transferTried ||= standard === "pass" || standard === "handoff";
    if (RECEIVER_NOTES.some((note) => choice.note?.startsWith(note))) this.log.receiverMoves++;
  }

  private baseline({ context, choice, plans }: Reading): Baseline {
    const plan = plans.find((p) => declarationIndex(context.point.candidates, p) === choice.index);
    return { index: choice.index, plan };
  }

  private root({ context }: Reading): Root {
    return { save: context.game.matchSave(), us: context.point.teamId };
  }

  private async passChance(reading: Reading, turn: TurnRecord): Promise<void> {
    this.log.offered++;
    const { c, carrier, plans, standard, context } = reading;
    const read = readPass(c, carrier, plans[0]);
    if (!read) return;
    const shortlistPass = shortlistHasPass(plans, context.point.candidates);
    const hard = this.settings.hard && shortlistPass ? await this.hardChoice(reading) : null;
    const oracle = passOracleDue(reading, turn) ? await this.passOracle(reading, read.real) : null;
    this.log.passChances.push({
      turn: turn.key,
      turnsLeft: c.board.turnsLeft,
      carrierGoal: toGoal(c.board, carrier.gridPosition),
      receivers: read.real.length,
      scoringReceivers: read.real.filter((r) => r.canScore).length,
      reason: standard === "pass" ? "passed" : read.reason,
      gap: read.gap,
      standard,
      shortlistPass,
      hard,
      oracle,
    });
  }

  private async hardChoice({ context, carrier }: Reading): Promise<ChoiceKind> {
    this.log.hardRuns++;
    const { index } = await this.hard.choose({ ...context, rng: this.rng });
    return kindOf(context.point.candidates[index], carrier.id);
  }

  private async passOracle(reading: Reading, real: Parameters<typeof rankReceivers>[0]): Promise<OracleResult | null> {
    if (this.settings.samples <= 0) return null;
    const picked = rankReceivers(real).slice(0, 1);
    const results = await compare({
      root: this.root(reading),
      baseline: this.baseline(reading),
      options: picked.map((r) => passSteps(reading.carrier.id, r.mate.gridPosition)),
      samples: this.settings.samples,
      seed: this.rng.int(2_147_483_647),
    });
    let best: OracleResult | null = null;
    for (const [i, result] of results.entries()) {
      const r = picked[i];
      if (r && (!best || result.diff > best.diff))
        best = { ...result, band: r.band, ahead: r.ahead, canScore: r.canScore };
    }
    return best;
  }

  private async rushChances(reading: Reading, turn: TurnRecord): Promise<void> {
    const { c, carrier } = reading;
    for (const player of c.board.ours) {
      if (player.id === carrier.id || !c.available.get(player.id)?.has("move")) continue;
      const threat = rushOnlyThreat({ c, carrier, player });
      if (!threat) continue;
      if (!turn.rush.has(player.id)) turn.rush.set(player.id, newRushChance(c, carrier, threat));
      if (!oracleDue(reading, turn, player.id) || threat.route.chance < RUSH_FLOOR) continue;
      turn.rushOracle = true;
      const oracle = await this.rushOracle(reading, player.id, threat);
      turn.rush.set(player.id, { ...newRushChance(c, carrier, threat), oracle });
    }
  }

  private async rushOracle(reading: Reading, playerId: string, threat: RushThreat): Promise<Gain | null> {
    if (this.settings.samples <= 0) return null;
    const [result] = await compare({
      root: this.root(reading),
      baseline: this.baseline(reading),
      options: [rushSteps(playerId, threat.route)],
      samples: this.settings.samples,
      seed: this.rng.int(2_147_483_647),
    });
    return result ?? null;
  }
}

const LAST_CALLS: ReadonlySet<ChoiceKind> = new Set(["carrier", "handoff", "end-turn"]);

function passOracleDue({ standard }: Reading, turn: TurnRecord): boolean {
  if (standard === "pass" || turn.passOracles >= 2) return false;
  if (turn.passOracles > 0 && !LAST_CALLS.has(standard)) return false;
  turn.passOracles++;
  return true;
}

function oracleDue({ context, choice, standard }: Reading, turn: TurnRecord, playerId: string): boolean {
  const mover = declaredPlayer(context.point.candidates[choice.index]);
  return !turn.rushOracle && (standard === "end-turn" || mover === playerId);
}

function newRushChance(c: Context, carrier: FieldPlayer, threat: RushThreat): RushChance {
  return {
    turnsLeft: c.board.turnsLeft,
    rushes: threat.rushes,
    chance: threat.route.chance,
    carrierThreat: toGoal(c.board, carrier.gridPosition) <= nextTurnReach(carrier),
    took: null,
    oracle: null,
  };
}

export const createProbe = (inner: Coach, log: TeamLog, settings: ProbeSettings): Coach =>
  new Probe(inner, log, settings);
