import {
  type GameFork,
  HeadlessGame,
} from "../../../src/headless/HeadlessGame";
import { enumerateDecision } from "../../../src/simulation/candidates";
import type { Activation } from "../../../src/simulation/ai/activations";
import { readBoard } from "../../../src/simulation/ai/board";
import { evaluate } from "../../../src/simulation/ai/evaluate";
import {
  type PlannerCoach,
  createPlannerCoach,
} from "../../../src/simulation/ai/planner";
import {
  type HandOverValue,
  sampleSeed,
} from "../../../src/simulation/ai/search";
import { DEFAULT_WEIGHTS } from "../../../src/simulation/ai/weights";
import { type CoachRng, createCoachRng } from "../../../src/simulation/rng";
import {
  GamePhase,
  type GameState,
  SubPhase,
} from "../../../src/types/GameState";

const PLAYOUT_COMMANDS = 200;
const MATCH_COMMANDS = 8000;

export interface Opening {
  index: number;
  plan: Activation | undefined;
}

export interface PlayOnRequest {
  root: GameFork;
  us: string;
  opening: Opening;
  seed: number;
}

export interface Capture<T> {
  scorers: readonly HandOverValue[];
  row: (game: HeadlessGame, side: string) => T;
}

export type Receiver = "us" | "them" | null;

export type RowKind = "cut" | "stop" | "hand-over" | "drive";

export interface CapturedRow<T> {
  side: string;
  kind: RowKind;
  receiver: Receiver;
  row: T;
}

export type CutKind = "hand-over" | "early" | "drive" | "reply" | "other";

export interface PlayedOn<T> {
  cuts: number[];
  cutKind: CutKind;
  receiver: Receiver;
  today: number;
  halfLead: number | null;
  finalLead: number | null;
  rows: CapturedRow<T>[];
}

interface Run {
  game: HeadlessGame;
  policy: PlannerCoach;
  rng: CoachRng;
  kicking: { team: string | null };
  startScore: GameState["score"];
  ourRoot: boolean;
}

const stateOf = (game: HeadlessGame): GameState =>
  game.ctx.gameService.getState();
const leadFor = (game: HeadlessGame, side: string) =>
  readBoard(game, side).lead;

async function opened({
  root,
  us,
  opening,
  seed,
}: PlayOnRequest): Promise<Run> {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  for (const command of root.since) await game.execute(command);
  const dice = game.ctx.rng.captureState();
  game.ctx.rng.restoreState({ ...dice, currentSeed: seed });
  const startScore = { ...stateOf(game).score };
  const ourRoot = stateOf(game).activeTeamId === us;
  const first = await enumerateDecision(game, null);
  const opener = first.candidates[opening.index];
  if (opener) await game.execute(opener.commands[0]);
  const policy = createPlannerCoach({ weights: DEFAULT_WEIGHTS });
  if (opening.plan) policy.remember(game, opening.plan);
  const rng = createCoachRng(sampleSeed(seed, opening.index));
  return { game, policy, rng, kicking: { team: null }, startScore, ourRoot };
}

async function stepOnce(run: Run): Promise<boolean> {
  const { game, kicking } = run;
  const state = stateOf(game);
  if (state.subPhase === SubPhase.SETUP_KICKING)
    kicking.team = state.activeTeamId;
  const point = await enumerateDecision(
    game,
    state.phase === GamePhase.PLAY ? null : kicking.team
  );
  if (point.candidates.length === 0) return true;
  const { index } = await run.policy.choose({
    game,
    get snapshot() {
      return game.snapshot();
    },
    point,
    rng: run.rng,
  });
  const candidate = point.candidates[index] ?? point.candidates[0];
  if (!candidate) return true;
  for (const command of candidate.commands) {
    const result = await game.execute(command);
    if (command.type === "kick-ball") kicking.team = point.teamId;
    if (!result.ok) return true;
  }
  return false;
}

const scoredSince = (
  game: HeadlessGame,
  start: GameState["score"],
  team: (id: string) => boolean
) =>
  Object.entries(stateOf(game).score).some(
    ([t, now]) => team(t) && now !== (start[t] ?? 0)
  );

function receiverAfter(
  game: HeadlessGame,
  side: string,
  start: GameState["score"]
): Receiver {
  if (scoredSince(game, start, (t) => t === side)) return "them";
  return scoredSince(game, start, (t) => t !== side) ? "us" : null;
}

function stopOf(
  run: Run,
  us: string,
  handedOver: boolean
): "drive" | "reply" | null {
  const state = stateOf(run.game);
  if (
    scoredSince(run.game, run.startScore, () => true) ||
    state.phase !== GamePhase.PLAY
  )
    return "drive";
  return handedOver && state.activeTeamId === us && !run.game.pendingDecision()
    ? "reply"
    : null;
}

async function reachedCut(run: Run, us: string): Promise<CutKind> {
  let handedOver = false;
  let wasOurs = run.ourRoot;
  for (let step = 0; step < PLAYOUT_COMMANDS; step++) {
    const ours = stateOf(run.game).activeTeamId === us;
    handedOver ||= !ours;
    const stop = stopOf(run, us, handedOver);
    if (stop) return stop;
    if (wasOurs && !ours) return step === 0 ? "early" : "hand-over";
    wasOurs = ours;
    if (await stepOnce(run)) return "other";
  }
  return "other";
}

interface Watch {
  active: string | null;
  inPlay: boolean;
  score: GameState["score"];
  todayAt: number | null;
}

function turnEnded(state: GameState, watch: Watch): string | null {
  const playing = state.phase === GamePhase.PLAY;
  return playing &&
    watch.inPlay &&
    watch.active &&
    state.activeTeamId !== watch.active
    ? watch.active
    : null;
}

function driveEnded(game: HeadlessGame, watch: Watch): boolean {
  const state = stateOf(game);
  const scored = JSON.stringify(state.score) !== JSON.stringify(watch.score);
  const halfEnded =
    watch.inPlay &&
    state.phase !== GamePhase.PLAY &&
    state.phase !== GamePhase.GAME_OVER;
  return scored || halfEnded;
}

function sidesOf(game: HeadlessGame, us: string): string[] {
  const rival = readBoard(game, us).rivals[0]?.team.id;
  return rival ? [us, rival] : [us];
}

interface Job<T> {
  run: Run;
  us: string;
  capture: Capture<T>;
}

function watchRows<T>(
  { run, us, capture }: Job<T>,
  watch: Watch
): CapturedRow<T>[] {
  const { game } = run;
  const state = stateOf(game);
  const rows: CapturedRow<T>[] = [];
  const ended = turnEnded(state, watch);
  if (ended)
    rows.push({
      side: ended,
      kind: "hand-over",
      receiver: null,
      row: capture.row(game, ended),
    });
  if (driveEnded(game, watch))
    for (const side of sidesOf(game, us))
      rows.push({
        side,
        kind: "drive",
        receiver: receiverAfter(game, side, watch.score),
        row: capture.row(game, side),
      });
  watch.active = state.activeTeamId;
  watch.inPlay = state.phase === GamePhase.PLAY;
  watch.score = { ...state.score };
  return rows;
}

function oldStop(run: Run, us: string): boolean {
  const state = stateOf(run.game);
  if (
    scoredSince(run.game, run.startScore, () => true) ||
    state.phase !== GamePhase.PLAY
  )
    return true;
  return state.activeTeamId === us && !run.game.pendingDecision();
}

const halfOver = (state: GameState, half2: boolean) =>
  state.turn.isHalf2 !== half2 ||
  state.phase === GamePhase.HALFTIME ||
  state.phase === GamePhase.GAME_OVER;

async function toFinalWhistle<T>(job: Job<T>, early: boolean) {
  const { run, us } = job;
  const half2 = stateOf(run.game).turn.isHalf2;
  const start = stateOf(run.game);
  const watch: Watch = {
    active: start.activeTeamId,
    inPlay: start.phase === GamePhase.PLAY,
    score: { ...start.score },
    todayAt: null,
  };
  const rows: CapturedRow<T>[] = [];
  let halfLead: number | null = null;
  for (let step = 0; step < MATCH_COMMANDS; step++) {
    const state = stateOf(run.game);
    if (halfLead === null && halfOver(state, half2))
      halfLead = leadFor(run.game, us);
    if (early && watch.todayAt === null && oldStop(run, us))
      watch.todayAt = evaluate(readBoard(run.game, us));
    if (state.phase === GamePhase.GAME_OVER) break;
    rows.push(...watchRows(job, watch));
    if (await stepOnce(run)) break;
  }
  const over = stateOf(run.game).phase === GamePhase.GAME_OVER;
  return {
    halfLead,
    finalLead: over ? leadFor(run.game, us) : null,
    rows,
    todayAt: watch.todayAt,
  };
}

function scoredAt<T>({ run, us, capture }: Job<T>, kind: CutKind) {
  const board = readBoard(run.game, us);
  const cutting = kind === "hand-over" || kind === "early";
  const scoring = cutting || kind === "drive";
  const cuts = capture.scorers.map((score) =>
    scoring ? (score(board) ?? evaluate(board)) : evaluate(board)
  );
  const receiver =
    kind === "drive" ? receiverAfter(run.game, us, run.startScore) : null;
  const rowKind: RowKind = cutting ? "cut" : "stop";
  const first: CapturedRow<T>[] =
    cutting || kind === "drive"
      ? [{ side: us, kind: rowKind, receiver, row: capture.row(run.game, us) }]
      : [];
  return { cuts, receiver, first, stopValue: evaluate(board) };
}

function todayOf(
  kind: CutKind,
  at: { cuts: number[]; stopValue: number },
  todayAt: number | null
): number {
  if (kind === "early") return todayAt ?? at.stopValue;
  return kind === "hand-over" ? (at.cuts[0] ?? at.stopValue) : at.stopValue;
}

export async function playOn<T>(
  request: PlayOnRequest,
  capture: Capture<T>
): Promise<PlayedOn<T>> {
  const run = await opened(request);
  const job = { run, us: request.us, capture };
  const cutKind = await reachedCut(run, request.us);
  const at = scoredAt(job, cutKind);
  const rest = await toFinalWhistle(job, cutKind === "early");
  const today = todayOf(cutKind, at, rest.todayAt);
  return {
    cuts: at.cuts,
    cutKind,
    receiver: at.receiver,
    today,
    halfLead: rest.halfLead,
    finalLead: rest.finalLead,
    rows: [...at.first, ...rest.rows],
  };
}
