import { type FieldPlayer as Player } from "./board";
import { PlayerStatus } from "../../types/Player";
import {
  type Board,
  type Square,
  distance,
  firstBall,
  key,
  canCarry,
  standing,
  toGoal,
} from "./board";
import { type Chance } from "./chance";
import { SPP_VALUES, sppValuesFor } from "../../game/progression/MatchStats";
import { type Route, routesFor, withTeamReroll } from "./routes";
import { type FoundRoute } from "./foundRoute";
import { type Weights } from "./weights";
import type { Available, Tier } from "./activations";
import { canStillScore } from "./latePlans";
import { type Removal, removalOf } from "./threatTargets";
import { clockFactor } from "./playerWorth";

export interface Context {
  goal: "attack" | "finish" | "protect";
  skillPlans: boolean;
  board: Board;
  w: Weights;
  available: Available;
  teamReroll: boolean;

  spareReroll: boolean;

  turnLeft: number;

  turnover: number;

  urgency: number;

  casualty: number;

  routes: (p: Player) => Map<number, Route>;

  plainRoutes: (p: Player) => Map<number, Route>;

  moveRoutes: (p: Player) => Map<number, Route>;

  removal: (target: Player) => Removal;
}

interface ContextArgs {
  board: Board;
  w: Weights;
  available: Available;
  skillPlans?: boolean;
}

export function context({
  board,
  w,
  available,
  skillPlans = true,
}: ContextArgs): Context {
  const teamReroll = board.gs.getRerollArbiter().teamRerollAvailable(board.us);
  const spareReroll = teamReroll && board.rerolls > board.turnsLeft;

  const plainCache = new Map<string, Map<number, FoundRoute>>();
  const rerollCache = new Map<string, Map<number, FoundRoute>>();
  const plainRoutes = (p: Player) => {
    let routes = plainCache.get(p.id);
    if (!routes)
      plainCache.set(p.id, (routes = routesFor({ board: board, player: p })));
    return routes;
  };
  const rerollRoutes = (p: Player) => {
    let routes = rerollCache.get(p.id);
    if (!routes)
      rerollCache.set(
        p.id,
        (routes = withTeamReroll(plainRoutes(p), p, (skill) =>
          board.gs.getRerollArbiter().skillRerollAvailable(p, skill)
        ))
      );
    return routes;
  };
  const removals = new Map<string, Removal>();
  const removal = (target: Player) => {
    let found = removals.get(target.id);
    if (!found) removals.set(target.id, (found = removalOf(board, w, target)));
    return found;
  };
  const ball = firstBall(board);
  const ballAt = ball.kind === "none" ? null : ball.at;
  const pace = ballAt ? toGoal(board, ballAt) / (board.turnsLeft + 1) : 0;

  const speed =
    board.ours.reduce((sum, p) => sum + p.stats.MA, 0) /
    Math.max(1, board.ours.length);
  return {
    goal: phaseGoal(board, available),
    skillPlans,
    board,
    w,
    available,
    teamReroll,
    spareReroll,
    urgency: (Math.min(3, Math.max(1, pace / 4)) * 6) / Math.max(3, speed),
    casualty:
      w.casualtyHit * casualtyWorth(board) * clockFactor(board, w.hitClock),
    turnLeft: 0,
    turnover: exposure(board, w, null),
    routes: teamReroll ? rerollRoutes : plainRoutes,
    plainRoutes,
    moveRoutes: spareReroll ? rerollRoutes : plainRoutes,
    removal,
  };
}

const variantRoots = new WeakMap<Context, Context>();

export const variantRoot = (c: Context): Context | undefined =>
  variantRoots.get(c);

export function forActivation(
  c: Context,
  player: Player,
  turnLeft: number
): Context {
  const variant = {
    ...c,
    turnLeft,
    turnover: exposure(c.board, c.w, player) + turnLeft,
  };
  variantRoots.set(variant, variantRoots.get(c) ?? c);
  return variant;
}

function exposure(board: Board, w: Weights, faller: Player | null): number {
  const turns = board.turnsLeft + 1;
  return (
    w.turnoverBase +
    w.turnoverRerolls * Math.max(0, 1 - board.rerolls / turns) +
    w.turnoverCarrier * carrierExposure(board, faller) +
    w.turnoverMarker * Number(marksTheirCarrier(board, faller)) +
    w.turnoverBehind * Math.max(0, -board.lead) * (1 - gameLeft(board))
  );
}

function marksTheirCarrier(board: Board, faller: Player | null): boolean {
  const ball = firstBall(board);
  return (
    faller !== null &&
    ball.kind === "carried" &&
    ball.carrier.teamId !== board.us &&
    standing(faller) &&
    distance(faller.gridPosition, ball.at) === 1
  );
}

function carrierExposure(board: Board, faller: Player | null): number {
  const ball = firstBall(board);
  if (ball.kind !== "carried" || ball.carrier.teamId !== board.us) return 0;
  if (ball.carrier.id === faller?.id || board.opponentTurnsLeft === 0) return 0;
  if (threats(board, ball.at) === 0) return 0;
  if (board.marks.getUint8(key(ball.at)) > 0) return 1;
  const corners = board.ours.filter(
    (p) =>
      p.id !== ball.carrier.id &&
      p.id !== faller?.id &&
      standing(p) &&
      Math.abs(p.gridPosition.x - ball.at.x) === 1 &&
      Math.abs(p.gridPosition.y - ball.at.y) === 1
  ).length;
  return corners >= 3 ? 0 : 1 - corners / 4;
}

function gameLeft(board: Board): number {
  return (board.turnsLeft + (board.half2 ? 0 : 6)) / 11;
}

function casualtyWorth(board: Board): number {
  const team = board.gs.getTeam(board.us);
  const values = team ? sppValuesFor(team.rosterName) : SPP_VALUES;
  return (
    (values.casualty / values.touchdown) *
    (SPP_VALUES.touchdown / SPP_VALUES.casualty)
  );
}

export const gamble = (c: Context, p: number, gain: number) =>
  p * gain - (1 - p) * (c.turnover + c.w.ownDown);

export const tierFor = (p: Chance, threshold: number, safe: Tier): Tier =>
  p >= threshold ? safe : "risky";

export function threats(board: Board, at: Square): number {
  return board.theirs.filter(
    (o) =>
      o.status !== PlayerStatus.STUNNED &&
      distance(o.gridPosition, at) <= o.stats.MA + 3
  ).length;
}

export function crowd(board: Board, at: Square): number {
  return board.theirs.filter(
    (o) => o.status === PlayerStatus.ACTIVE && distance(o.gridPosition, at) <= 3
  ).length;
}

export const movingMates = (c: Context, carrier: Player): Player[] =>
  c.board.ours.filter(
    (p) =>
      p.id !== carrier.id &&
      standing(p) &&
      canCarry(p) &&
      c.available.get(p.id)?.has("move") === true
  );

export function scoreChanceOf(c: Context, player: Player): number {
  let best = 0;
  for (const r of c.routes(player).values())
    if (toGoal(c.board, r.to) === 0) best = Math.max(best, r.chance);
  return best;
}

export function bestReach(c: Context, player: Player): number {
  const here = toGoal(c.board, player.gridPosition);
  const square = c.w.advance * c.urgency;
  if (square <= 0) return here;
  let best = 0;
  for (const route of c.moveRoutes(player).values()) {
    const gained = (here - toGoal(c.board, route.to)) * square;
    best = Math.max(best, gamble(c, route.chance, gained));
  }
  return here - best / square;
}

function phaseGoal(board: Board, available: Available): Context["goal"] {
  if (board.turnsLeft > 1) return "attack";
  return canStillScore(board, available) ? "finish" : "protect";
}
