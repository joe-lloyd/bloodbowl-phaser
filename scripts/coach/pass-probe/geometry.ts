import { PassController } from "../../../src/game/controllers/PassController";
import { type Context, scoreChanceOf } from "../../../src/simulation/ai/activationContext";
import {
  type FieldPlayer,
  type Square,
  canCarry,
  carriedBy,
  distance,
  key,
  standing,
  toGoal,
} from "../../../src/simulation/ai/board";
import { nextTurnReach } from "../../../src/simulation/ai/latePlans";
import { type Route } from "../../../src/simulation/ai/routes";
import { SkillType, hasSkill } from "../../../src/types/Skills";

export const LONG_PASS = 2;

export interface Receiver {
  mate: FieldPlayer;
  band: number;
  ahead: number;
  inEndZone: boolean;
  available: boolean;
  canScore: boolean;
}

export const mayTransfer = (carrier: FieldPlayer) =>
  !hasSkill(carrier.skills, SkillType.MY_BALL);

const mayThrow = (carrier: FieldPlayer) => carrier.stats.PA > 0 && mayTransfer(carrier);

export function catchers(c: Context, carrier: FieldPlayer): FieldPlayer[] {
  return c.board.ours.filter(
    (mate) =>
      mate.id !== carrier.id &&
      standing(mate) &&
      canCarry(mate) &&
      carriedBy(c.board, mate) === undefined
  );
}

function receiverOf(c: Context, carrier: FieldPlayer, mate: FieldPlayer): Receiver | null {
  const band = PassController.rangeValue(carrier.gridPosition, mate.gridPosition);
  if (band === null) return null;
  const goal = toGoal(c.board, mate.gridPosition);
  const available = c.available.has(mate.id);
  return {
    mate,
    band,
    ahead: toGoal(c.board, carrier.gridPosition) - goal,
    inEndZone: goal === 0,
    available,
    canScore: goal === 0 || (available && scoreChanceOf(c, mate) > 0),
  };
}

export function receivers(c: Context, carrier: FieldPlayer): Receiver[] {
  if (!mayThrow(carrier)) return [];
  return catchers(c, carrier).flatMap((mate) => receiverOf(c, carrier, mate) ?? []);
}

const REAL_GAIN = 3;

export const isRealChance = (r: Receiver) => r.band <= LONG_PASS && (r.canScore || r.ahead >= REAL_GAIN);

export interface ThreatArgs {
  c: Context;
  carrier: FieldPlayer;
  player: FieldPlayer;
}

function deliverable(carrier: FieldPlayer, at: Square): boolean {
  if (!mayTransfer(carrier)) return false;
  if (distance(carrier.gridPosition, at) - 1 <= nextTurnReach(carrier)) return true;
  const band = PassController.rangeValue(carrier.gridPosition, at);
  return mayThrow(carrier) && band !== null && band <= LONG_PASS;
}

export function threatSquare({ c, carrier, player }: ThreatArgs, at: Square): boolean {
  const goal = toGoal(c.board, at);
  return goal > 0 && goal <= nextTurnReach(player) && deliverable(carrier, at);
}

const rushes = (route: Route) => route.rolls.filter((roll) => roll.kind === "rush").length;

const pureRush = (route: Route) => route.rolls.length > 0 && route.rolls.every((roll) => roll.kind === "rush");

export interface RushThreat {
  route: Route;
  rushes: number;
}

export function rushOnlyThreat(args: ThreatArgs): RushThreat | null {
  const { c, player } = args;
  if (threatSquare(args, player.gridPosition)) return null;
  let best: Route | null = null;
  for (const route of c.plainRoutes(player).values()) {
    if (!threatSquare(args, route.to) || c.board.marks.getUint8(key(route.to)) > 0) continue;
    if (route.chance >= c.w.safeMove) return null;
    if (pureRush(route) && (!best || route.chance > best.chance)) best = route;
  }
  return best ? { route: best, rushes: rushes(best) } : null;
}
