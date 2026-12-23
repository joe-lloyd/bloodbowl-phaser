import {
  type FieldPlayer as Player,
  type Square,
  key,
  neighbours,
} from "./board";
import {
  passAccuracyModifier,
  throwConditions,
} from "../../game/rules/rollPreview";
import { requiredRoll } from "../../game/rules/rollTargets";
import type { PassRange } from "../../game/controllers/PassController";
import { SkillType, hasSkill } from "../../types/Skills";
import { passRange } from "./passRange";
import { type Chance, type RollTarget, IMPOSSIBLE } from "./chance";
import { type Route } from "./routes";
import { notIntercepted } from "./interception";
import { movedTo } from "./movedTo";
import type { Context } from "./activationContext";
import { SET_PIECE_ROLL } from "./setPieceRolls";
import { accuracyCounts, passScatter } from "./teammateActivations";

export interface ThrowSpot {
  route: Route | null;
  throwRoll: number;
  strays: Chance;
  intercepted: Chance;
}

export interface Aimed {
  thrower: Player;
  mate: Player;
  aim: Square;
  range: PassRange;
  opponents: Player[];
}

export interface PassOdds {
  target: number;
  clear: number;
  strays: Chance;
}

export function landsForCatch(c: Context, mate: Player, aim: Square): Chance {
  const odds = passScatter(aim);
  const at = (s: Square) => odds.get(key(s)) ?? IMPOSSIBLE;
  if (!hasSkill(mate.skills, SkillType.DIVING_CATCH)) return at(aim);
  const open = (s: Square) => {
    const sitter = c.board.occupant[key(s)];
    return !sitter || sitter.id === mate.id;
  };
  return neighbours(aim)
    .filter((s) => open(s))
    .reduce((sum, s) => sum + at(s), at(aim));
}

export function passOdds(c: Context, aimed: Aimed): PassOdds {
  const { thrower, mate, aim, range, opponents } = aimed;
  const state = c.board.gs.getState();
  const conditions = throwConditions(state, thrower, range.type);
  const modifier = passAccuracyModifier({
    player: thrower,
    opponents,
    conditions,
    range,
  });
  const { PA } = thrower.stats;
  const [accurate, fumble] = accuracyCounts(PA, modifier, "pass");
  const inaccurate = (6 - accurate - fumble) / 6;
  return {
    target: requiredRoll(PA, modifier),
    clear: fumble + 1,
    strays: inaccurate > 0 ? inaccurate * landsForCatch(c, mate, aim) : 0,
  };
}

interface SpotArgs {
  c: Context;
  carrier: Player;
  mate: Player;
  setPiece: boolean;
}

function spotFor(args: SpotArgs, route: Route | null): ThrowSpot | null {
  const { c, carrier, mate, setPiece } = args;
  const from = route?.to ?? carrier.gridPosition;
  const range = passRange(from, mate.gridPosition);
  if (!range) return null;
  const thrower = movedTo(c.board, carrier, from);
  const aim = mate.gridPosition;
  const opponents = c.board.theirs;
  const odds = passOdds(c, { thrower, mate, aim, range, opponents });
  return {
    route,
    throwRoll: setPiece ? SET_PIECE_ROLL : odds.target,
    strays: setPiece ? IMPOSSIBLE : odds.strays,
    intercepted: notIntercepted(c, thrower, aim),
  };
}

const rollKey = (roll: RollTarget) =>
  `${roll.kind}${String(roll.target)}${String(roll.noSkillReroll)}${String(roll.holds)}`;

const rollKeys = (spot: ThrowSpot) =>
  (spot.route?.rolls ?? []).map((roll) => rollKey(roll));

function within(inner: readonly string[], outer: readonly string[]): boolean {
  const left = [...outer];
  return inner.every((roll) => {
    const at = left.indexOf(roll);
    if (at !== -1) left.splice(at, 1);
    return at !== -1;
  });
}

interface Spot {
  spot: ThrowSpot;
  rolls: string[];
}

const noWorse = (a: Spot, b: Spot) =>
  a.spot.throwRoll <= b.spot.throwRoll &&
  a.spot.strays >= b.spot.strays &&
  a.spot.intercepted >= b.spot.intercepted &&
  within(a.rolls, b.rolls);

export function throwSpots(
  args: SpotArgs,
  throwFrom: readonly (Route | null)[]
): ThrowSpot[] {
  const distinct = new Map<string, Spot>();
  for (const route of throwFrom) {
    const spot = spotFor(args, route);
    if (!spot) continue;
    const rolls = rollKeys(spot).sort();
    const id = `${String(spot.throwRoll)}|${String(spot.strays)}|${String(spot.intercepted)}|${rolls.join(",")}`;
    if (!distinct.has(id)) distinct.set(id, { spot, rolls });
  }
  const spots = [...distinct.values()];
  return spots
    .filter((a) => spots.every((b) => b === a || !noWorse(b, a)))
    .map(({ spot }) => spot);
}
