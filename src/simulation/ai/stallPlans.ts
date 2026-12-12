import {
  type FieldPlayer as Player,
  type Square,
  canCarry,
  distance,
  sidelineGap,
  toGoal,
} from "./board";
import {
  canScoreWithoutDice,
  stallingHitsOn,
} from "../../game/rules/stalling";
import { activeRules } from "../../game/variants/activeMatch";
import { SkillType, hasSkill } from "../../types/Skills";
import { d6, injuryCasualtyChance } from "./chance";
import { type Route, fallRisk } from "./routes";
import type { Context } from "./activationContext";
import { injuryRiskValue, reachChance, stripChance } from "./latePlans";

const STALL_TURNS = 2;

const STEADY_FOOTING_ROLL = 6;

interface Park {
  route: Route;
  value: number;
}

interface Stall {
  reply: number;
  hold: number;
  park: Park | null;
}

const atLeast = (target: number) => Math.max(0, Math.min(6, 7 - target)) / 6;

function flagged(c: Context, carrier: Player): boolean {
  const { board } = c;
  const state = board.gs.getState();
  const active = state.activePlayer;
  if (active?.id === carrier.id) return active.stalling === true;
  return canScoreWithoutDice({
    player: carrier,
    state,
    players: board.everyone,
    frame: board.seat.frame,
  });
}

function crowdHit(c: Context, carrier: Player): number {
  if (!flagged(c, carrier)) return 0;
  const { stallingPenalty } = activeRules();
  const turn = c.board.gs.getState().turn.turnNumber;
  const hit = atLeast(stallingHitsOn(stallingPenalty, turn));
  const keepsFeet =
    stallingPenalty === "crowd" &&
    hasSkill(carrier.skills, SkillType.STEADY_FOOTING);
  return keepsFeet ? hit * (1 - d6(STEADY_FOOTING_ROLL)) : hit;
}

function hitCost(c: Context, carrier: Player): number {
  const lost = c.turnover + c.w.ownDown + c.w.ballLoss;
  if (activeRules().stallingPenalty !== "bottle") return lost;
  return lost + injuryCasualtyChance(carrier) * injuryRiskValue(c, carrier);
}

function replyCost(c: Context, carrier: Player, turns: number): number {
  const { board, w } = c;
  if (turns <= 0) return 0;
  const at = carrier.gridPosition;
  let best = 0;
  for (const scorer of board.theirs) {
    if (!canCarry(scorer)) continue;
    const length = toGoal(board, at) + toGoal(board, at, scorer.teamId);
    const left = Math.max(0, length - w.kickDepth);
    best = Math.max(best, reachChance(board, scorer, { left, turns }));
  }
  return w.stopScore * w.touchdown * best;
}

function keeper(c: Context, carrier: Player): (at: Square) => number {
  const { board, w } = c;
  const scored =
    w.touchdown - replyCost(c, carrier, board.opponentTurnsLeft - 1);
  return (at) => {
    const moved = { ...carrier, gridPosition: at };
    const run = reachChance(board, moved, {
      left: toGoal(board, at),
      turns: board.turnsLeft,
    });
    if (board.opponentTurnsLeft === 0) return run * scored;
    const strip = stripChance(c, moved, at);
    return (1 - strip) * run * scored - strip * w.ballLoss;
  };
}

const safety = (c: Context, at: Square) =>
  Math.min(99, ...c.board.theirs.map((o) => distance(o.gridPosition, at))) +
  Math.min(2, sidelineGap(c.board, at));

function better(c: Context, park: Park, best: Park | null): boolean {
  if (!best) return true;
  if (park.value !== best.value) return park.value > best.value;
  return safety(c, park.route.to) > safety(c, best.route.to);
}

function bestPark(
  c: Context,
  routes: Iterable<Route>,
  price: (route: Route) => number
): Park | null {
  let best: Park | null = null;
  for (const route of routes) {
    if (toGoal(c.board, route.to) === 0) continue;
    const park = { route, value: price(route) };
    if (better(c, park, best)) best = park;
  }
  return best;
}

export function stallOf(c: Context, carrier: Player): Stall | null {
  const { board, w } = c;
  if (board.lead <= 0 || board.turnsLeft < 1 || board.turnsLeft > STALL_TURNS)
    return null;
  const hit = crowdHit(c, carrier);
  const crowd = hit * hitCost(c, carrier);
  const keep = keeper(c, carrier);
  const ended = (at: Square) => (1 - hit) * keep(at) - crowd;
  const acting = board.gs.getState().activePlayer?.id === carrier.id;
  const fail = c.turnover + w.ownDown + w.ballLoss;
  return {
    reply: replyCost(c, carrier, board.opponentTurnsLeft),
    hold: acting ? ended(carrier.gridPosition) : keep(carrier.gridPosition),
    park: bestPark(
      c,
      c.routes(carrier).values(),
      (route) => route.chance * ended(route.to) - fallRisk(route) * fail
    ),
  };
}
