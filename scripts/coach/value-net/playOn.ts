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

export interface CapturedRow<T> {
  side: string;
  cut: boolean;
  row: T;
}

export interface PlayedOn<T> {
  cuts: number[];
  cutKind: "hand-over" | "stop";
  halfLead: number | null;
  finalLead: number | null;
  rows: CapturedRow<T>[];
}

interface Run {
  game: HeadlessGame;
  policy: PlannerCoach;
  rng: CoachRng;
  kicking: { team: string | null };
  startScore: string;
}

const stateOf = (game: HeadlessGame): GameState =>
  game.ctx.gameService.getState();
const scoreOf = (game: HeadlessGame) => JSON.stringify(stateOf(game).score);
const leadFor = (game: HeadlessGame, side: string) =>
  readBoard(game, side).lead;

async function opened({ root, opening, seed }: PlayOnRequest): Promise<Run> {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  for (const command of root.since) await game.execute(command);
  const dice = game.ctx.rng.captureState();
  game.ctx.rng.restoreState({ ...dice, currentSeed: seed });
  const startScore = scoreOf(game);
  const first = await enumerateDecision(game, null);
  const opener = first.candidates[opening.index];
  if (opener) await game.execute(opener.commands[0]);
  const policy = createPlannerCoach({ weights: DEFAULT_WEIGHTS });
  if (opening.plan) policy.remember(game, opening.plan);
  const rng = createCoachRng(sampleSeed(seed, opening.index));
  return { game, policy, rng, kicking: { team: null }, startScore };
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

function stopped(run: Run, ours: boolean, handedOver: boolean): boolean {
  const state = stateOf(run.game);
  return (
    scoreOf(run.game) !== run.startScore ||
    state.phase !== GamePhase.PLAY ||
    (handedOver && ours && !run.game.pendingDecision())
  );
}

async function reachedHandOver(run: Run, us: string): Promise<boolean> {
  let handedOver = false;
  let wasOurs = stateOf(run.game).activeTeamId === us;
  for (let step = 0; step < PLAYOUT_COMMANDS; step++) {
    const ours = stateOf(run.game).activeTeamId === us;
    handedOver ||= !ours;
    if (stopped(run, ours, handedOver)) return false;
    if (wasOurs && !ours) return true;
    wasOurs = ours;
    if (await stepOnce(run)) return false;
  }
  return false;
}

const halfOver = (state: GameState, half2: boolean) =>
  state.turn.isHalf2 !== half2 ||
  state.phase === GamePhase.HALFTIME ||
  state.phase === GamePhase.GAME_OVER;

interface Watch {
  active: string | null;
  inPlay: boolean;
}

function endedTurn(state: GameState, watch: Watch): string | null {
  const playing = state.phase === GamePhase.PLAY;
  const ended =
    playing &&
    watch.inPlay &&
    watch.active &&
    state.activeTeamId !== watch.active
      ? watch.active
      : null;
  watch.active = state.activeTeamId;
  watch.inPlay = playing;
  return ended;
}

async function toFinalWhistle<T>(run: Run, us: string, capture: Capture<T>) {
  const half2 = stateOf(run.game).turn.isHalf2;
  const watch: Watch = {
    active: stateOf(run.game).activeTeamId,
    inPlay: stateOf(run.game).phase === GamePhase.PLAY,
  };
  const rows: CapturedRow<T>[] = [];
  let halfLead: number | null = null;
  for (let step = 0; step < MATCH_COMMANDS; step++) {
    const state = stateOf(run.game);
    if (halfLead === null && halfOver(state, half2))
      halfLead = leadFor(run.game, us);
    if (state.phase === GamePhase.GAME_OVER) break;
    const side = endedTurn(state, watch);
    if (side) rows.push({ side, cut: false, row: capture.row(run.game, side) });
    if (await stepOnce(run)) break;
  }
  const over = stateOf(run.game).phase === GamePhase.GAME_OVER;
  return { halfLead, finalLead: over ? leadFor(run.game, us) : null, rows };
}

function cutScores<T>(run: Run, us: string, capture: Capture<T>) {
  const board = readBoard(run.game, us);
  return capture.scorers.map((score) => score(board) ?? evaluate(board));
}

export async function playOn<T>(
  request: PlayOnRequest,
  capture: Capture<T>
): Promise<PlayedOn<T>> {
  const run = await opened(request);
  const handedOver = await reachedHandOver(run, request.us);
  const cuts = handedOver
    ? cutScores(run, request.us, capture)
    : capture.scorers.map(() => evaluate(readBoard(run.game, request.us)));
  const first: CapturedRow<T>[] = handedOver
    ? [{ side: request.us, cut: true, row: capture.row(run.game, request.us) }]
    : [];
  const rest = await toFinalWhistle(run, request.us, capture);
  return {
    cuts,
    cutKind: handedOver ? "hand-over" : "stop",
    halfLead: rest.halfLead,
    finalLead: rest.finalLead,
    rows: [...first, ...rest.rows],
  };
}
