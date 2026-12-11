import { GameConfig } from "../../config/GameConfig";
import { teamRerollsLeft } from "../../game/teamRerolls";
import { GamePhase } from "../../types/GameState";
import { PlayerStatus } from "../../types/Player";
import type { Team } from "../../types/Team";
import {
  DEFAULT_GAME_TYPE,
  type MatchType,
} from "../../game/variants/gameTypes";
import {
  POINTS_PER_TOUCHDOWN,
  type BallView,
  type Board,
  type FieldPlayer,
  type Square,
  carriesFor,
  distance,
  key,
  pitchCentre,
  standing,
  toGoal,
} from "./board";
import {
  DEATHBOWL_HAND_OVER_WEIGHTS,
  EVALUATION_WEIGHTS,
  HAND_OVER_RESTART,
  HAND_OVER_WEIGHTS,
} from "./evaluationWeights";
import { type Clock, NEXT_MATCH_HALVES, goneWorth } from "./squads";
import { resultStake } from "./latePlans";
import { pinHold } from "./chompPin";

export const FEATURES = [
  "half2",
  "turns",
  "lead",
  "ours",
  "oursTurns",
  "oursToGoal",
  "oursMarks",
  "oursCorners",
  "oursInReach",
  "theirs",
  "theirsTurns",
  "theirsToGoal",
  "theirsMarkers",
  "theirsInReach",
  "loose",
  "looseNearer",
  "standingOurs",
  "standingTheirs",
  "outOurs",
  "outTheirs",
  "rerollsOurs",
  "rerollsTheirs",
  "leaderGap",
  "centre",
  "oursAtEnd",
  "oursInReachAtEnd",
  "oursToGoalAtEnd",
  "goneOurs",
  "goneTheirs",
  "driveOver",
] as const;

export type Feature = (typeof FEATURES)[number];

export type Receiver = "us" | "them" | null;
export type EvaluationWeights = Record<"bias" | Feature, number>;

const ZERO_FEATURES: Record<Feature, number> = {
  half2: 0,
  turns: 0,
  lead: 0,
  ours: 0,
  oursTurns: 0,
  oursToGoal: 0,
  oursMarks: 0,
  oursCorners: 0,
  oursInReach: 0,
  theirs: 0,
  theirsTurns: 0,
  theirsToGoal: 0,
  theirsMarkers: 0,
  theirsInReach: 0,
  loose: 0,
  looseNearer: 0,
  standingOurs: 0,
  standingTheirs: 0,
  outOurs: 0,
  outTheirs: 0,
  rerollsOurs: 0,
  rerollsTheirs: 0,
  leaderGap: 0,
  centre: 0,
  oursAtEnd: 0,
  oursInReachAtEnd: 0,
  oursToGoalAtEnd: 0,
  goneOurs: 0,
  goneTheirs: 0,
  driveOver: 0,
};

function outCount(board: Board, team: string): number {
  return (board.gs.getTeam(team)?.players ?? []).filter(
    (player) =>
      player.status === PlayerStatus.KO ||
      player.status === PlayerStatus.INJURED ||
      player.status === PlayerStatus.DEAD
  ).length;
}

const meanOverRivals = (board: Board, count: (team: Team) => number) =>
  board.rivals.reduce((sum, { team }) => sum + count(team), 0) /
  board.rivals.length;

const inReach = (board: Board, carrier: FieldPlayer, dist: number) =>
  Number(dist <= carrier.stats.MA + 2) * (1 - pinHold(board, carrier));

function ourCarrierFeatures(
  board: Board,
  carrier: FieldPlayer,
  f: Record<Feature, number>
): void {
  const at = carrier.gridPosition;
  const dist = toGoal(board, at);
  f.ours += 1;
  f.oursTurns += f.turns;
  f.oursToGoal += dist / board.goalScale;
  f.oursMarks += board.marks.getUint8(key(at));
  f.oursCorners += board.ours.filter(
    (p) =>
      standing(p) &&
      Math.abs(p.gridPosition.x - at.x) === 1 &&
      Math.abs(p.gridPosition.y - at.y) === 1
  ).length;
  f.oursInReach += inReach(board, carrier, dist);
}

function theirCarrierFeatures(
  board: Board,
  carrier: FieldPlayer,
  f: Record<Feature, number>
): void {
  const at = carrier.gridPosition;
  const dist = toGoal(board, at, carrier.teamId);
  f.theirs += 1;
  f.theirsTurns += f.turns;
  f.theirsToGoal += dist / board.goalScale;
  f.theirsMarkers += board.ours.filter(
    (p) => standing(p) && distance(p.gridPosition, at) === 1
  ).length;
  f.theirsInReach += inReach(board, carrier, dist);
}

function looseFeatures(
  board: Board,
  at: Square,
  f: Record<Feature, number>
): void {
  const nearest = (players: Board["ours"]) =>
    Math.min(
      10,
      ...players.filter(standing).map((p) => distance(p.gridPosition, at))
    );
  f.loose += 1;
  f.looseNearer += (nearest(board.theirs) - nearest(board.ours)) / 10;
}

function ballFeatures(
  board: Board,
  ball: BallView,
  f: Record<Feature, number>
): void {
  if (ball.kind === "loose") {
    looseFeatures(board, ball.at, f);
    return;
  }
  if (ball.kind === "none") return;
  const { carrier } = ball;
  if (toGoal(board, carrier.gridPosition, carrier.teamId) === 0) return;
  if (carrier.teamId === board.us) ourCarrierFeatures(board, carrier, f);
  else theirCarrierFeatures(board, carrier, f);
}

const CENTRE_REACH = 2;

function nearCentre(players: readonly FieldPlayer[]): number {
  const centre = pitchCentre();
  return players.filter(
    (p) => standing(p) && distance(p.gridPosition, centre) <= CENTRE_REACH
  ).length;
}

function plusFeatures(board: Board, f: Record<Feature, number>): void {
  const points = board.gs.getState().points ?? {};
  const ours = points[board.us] ?? 0;
  const top = Math.max(ours, ...board.rivals.map(({ team }) => points[team.id] ?? 0));
  f.leaderGap = (ours - top) / POINTS_PER_TOUCHDOWN;
  f.centre = nearCentre(board.ours) - nearCentre(board.theirs) / board.rivals.length;
}

const halfLeft = (board: Board) =>
  Math.max(0, GameConfig.TURNS_PER_HALF - board.gs.getTurnNumber(board.us)) /
  GameConfig.TURNS_PER_HALF;

type Halves = Omit<Clock, "nextMatch">;

type Gone = Pick<Record<Feature, number>, "goneOurs" | "goneTheirs">;

function goneFeatures(
  board: Board,
  halves: Halves,
  nextMatch: () => number
): Gone {
  const serious = board.gs.getState().seriousKnockoutIds ?? [];
  const gone = (team: Team) =>
    goneWorth(team, serious, {
      ...halves,
      nextMatch: carriesFor(board, team.id) ? nextMatch() : 0,
    });
  const ourTeam = board.gs.getTeam(board.us);
  return {
    goneOurs: ourTeam ? gone(ourTeam) : 0,
    goneTheirs: meanOverRivals(board, gone),
  };
}

function clockFeatures(board: Board, f: Record<Feature, number>): void {
  const halves: Halves = {
    thisHalf: halfLeft(board),
    nextHalf: board.half2 ? 0 : 1,
  };
  if (halves.thisHalf === 0) {
    f.oursAtEnd = f.ours;
    f.oursInReachAtEnd = f.oursInReach;
    f.oursToGoalAtEnd = f.oursToGoal;
  }
  const gone = goneFeatures(
    board,
    halves,
    () => NEXT_MATCH_HALVES * (1 - resultStake(board))
  );
  f.goneOurs = gone.goneOurs;
  f.goneTheirs = gone.goneTheirs;
  f.driveOver = board.gs.getState().phase === GamePhase.PLAY ? 0 : 1;
}

function finalWhistle(board: Board, w: EvaluationWeights): number {
  const gone = goneFeatures(
    board,
    { thisHalf: 0, nextHalf: 0 },
    () => NEXT_MATCH_HALVES
  );
  return board.lead + w.goneOurs * gone.goneOurs + w.goneTheirs * gone.goneTheirs;
}

export function features(board: Board): Record<Feature, number> {
  const state = board.gs.getState();
  const f = {
    ...ZERO_FEATURES,
    half2: board.half2 ? 1 : 0,
    turns: board.turnsLeft / GameConfig.TURNS_PER_HALF,
    lead: board.lead,
    standingOurs: board.ours.filter(standing).length,
    standingTheirs: board.theirs.filter(standing).length / board.rivals.length,
    outOurs: outCount(board, board.us),
    outTheirs: meanOverRivals(board, (team) => outCount(board, team.id)),
    rerollsOurs: board.rerolls,
    rerollsTheirs: meanOverRivals(board, (team) =>
      teamRerollsLeft(state, team)
    ),
  };
  for (const ball of board.balls) ballFeatures(board, ball, f);
  clockFeatures(board, f);
  if (board.rivals.length > 1) plusFeatures(board, f);
  return f;
}

const WEIGHTS_BY_TYPE: Record<MatchType, EvaluationWeights> = {
  sevens: EVALUATION_WEIGHTS,
  "gutter-bowl": EVALUATION_WEIGHTS,
  "street-bowl": EVALUATION_WEIGHTS,
  "beach-bowl": EVALUATION_WEIGHTS,
  deathbowl: { ...EVALUATION_WEIGHTS, leaderGap: 0.1, centre: 0.03 },
};

export const evaluationWeightsFor = (type: MatchType): EvaluationWeights =>
  WEIGHTS_BY_TYPE[type];

export function evaluate(
  board: Board,
  w: EvaluationWeights = evaluationWeightsFor(
    board.gs.getState().gameType ?? DEFAULT_GAME_TYPE
  )
): number {
  const f = features(board);
  return FEATURES.reduce(
    (value, n) => value + w[n] * f[n],
    board.lead + w.bias
  );
}

export function handOverScore(board: Board): number | null {
  const state = board.gs.getState();
  const type = state.gameType ?? DEFAULT_GAME_TYPE;
  if (type !== "deathbowl" && board.rivals.length !== 1) return null;
  const w = type === "deathbowl" ? DEATHBOWL_HAND_OVER_WEIGHTS : HAND_OVER_WEIGHTS;
  if (state.phase === GamePhase.GAME_OVER) return finalWhistle(board, w);
  return evaluate(board, w);
}

function secondHalfRestart(board: Board, receiver: Receiver): number {
  const left = halfLeft(board);
  if (receiver === null || !board.half2 || left >= 1) return 0;
  return receiver === "us" ? left : -left;
}

export function driveOverScore(
  board: Board,
  receiver: Receiver
): number | null {
  const value = handOverScore(board);
  const { phase, gameType } = board.gs.getState();
  if (value === null || phase === GamePhase.GAME_OVER || gameType === "deathbowl")
    return value;
  return value + HAND_OVER_RESTART * secondHalfRestart(board, receiver);
}
