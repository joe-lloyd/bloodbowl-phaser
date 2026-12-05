import { type FieldPlayer as Player } from "./board";
import { passTarget, throwConditions } from "../../game/rules/rollPreview";
import { passRange } from "./passRange";
import { type Chance, type RollTarget } from "./chance";
import { type Route } from "./routes";
import { notIntercepted } from "./interception";
import type { Context } from "./activationContext";
import { SET_PIECE_ROLL } from "./setPieceRolls";

export interface ThrowSpot {
  route: Route | null;
  throwRoll: number;
  intercepted: Chance;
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
  const thrower = { ...carrier, gridPosition: from };
  const state = c.board.gs.getState();
  const conditions = throwConditions(state, thrower, range.type);
  return {
    route,
    throwRoll: setPiece
      ? SET_PIECE_ROLL
      : passTarget(thrower, c.board.theirs, conditions, range),
    intercepted: notIntercepted(c, from, mate.gridPosition),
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
    const id = `${String(spot.throwRoll)}|${String(spot.intercepted)}|${rolls.join(",")}`;
    if (!distinct.has(id)) distinct.set(id, { spot, rolls });
  }
  const spots = [...distinct.values()];
  return spots
    .filter((a) => spots.every((b) => b === a || !noWorse(b, a)))
    .map(({ spot }) => spot);
}
