import { RECKLESS_CROSSING_TARGET } from "../../game/rules/barricades";
import { type Square, key } from "./board";
import { CERTAIN, type Chance, type RollTarget, type Rerolls, chainWith } from "./chance";
import {
  FIRST_DODGE,
  MARK_ROWS,
  type RouteGrid,
  type SquareRules,
  squareAt,
} from "./routeRules";
import type { Route } from "./routes";

export interface Walk {
  rules: SquareRules;
  grid: RouteGrid;
  start: number;
  normal: number;
  trail: Int32Array;
}

export interface Leg {
  readonly walk: Walk;
  readonly to: Square;
  readonly squares: number;
  readonly first: number;
  readonly end: number;
  readonly certain: boolean;
}

const NO_ROLLS: RollTarget[] = [];

const landedOn = (step: number): number => (step < 0 ? -step - 1 : step);

function pathAlong({ walk, first, end }: Leg): Square[] {
  return Array.from(walk.trail.subarray(first, end), (step) =>
    squareAt(landedOn(step), walk.grid.width)
  );
}

interface Stride {
  walk: Walk;
  rolls: RollTarget[];
  from: number;
  used: number;
  dodged: boolean;
}

const rushRoll = ({ rules }: Walk): RollTarget => ({
  kind: "rush",
  target: rules.rush.target,
});

function crosses({ starts, ends, crossing }: RouteGrid, from: number, to: number) {
  const last = starts[from + 1] ?? 0;
  for (let edge = starts[from] ?? 0; edge < last; edge++)
    if (ends[edge] === to) return crossing[edge] === 1;
  return false;
}

function dodgeRoll(stride: Stride, to: number): RollTarget {
  const { rules } = stride.walk;
  const row =
    (stride.dodged ? 0 : FIRST_DODGE) +
    (rules.leaving[stride.from] ?? 0) * MARK_ROWS +
    (rules.markers[to] ?? 0);
  return {
    kind: "dodge",
    target: rules.dodgeTargets[row] ?? 7,
    ...(rules.tackled[stride.from] === 1 && { noSkillReroll: true as const }),
  };
}

function stepRolls(stride: Stride, to: number): void {
  const { walk, rolls, from } = stride;
  if (stride.used >= walk.normal) rolls.push(rushRoll(walk));
  if (walk.rules.leaves[from] === 1) {
    const escape = walk.rules.escape[from] ?? 1;
    if (escape < 1)
      rolls.push({ kind: "escape", target: Math.round(7 - escape * 6) });
    rolls.push(dodgeRoll(stride, to));
    stride.dodged = true;
  }
  if (crosses(walk.grid, from, to))
    rolls.push({ kind: "barricade", target: RECKLESS_CROSSING_TARGET });
  stride.used += 1;
}

function jumpRolls(stride: Stride, to: number): void {
  const { walk, rolls, from } = stride;
  if (stride.used >= walk.normal) rolls.push(rushRoll(walk));
  if (stride.used + 1 >= walk.normal) rolls.push(rushRoll(walk));
  const edge = walk.rules
    .jumps(squareAt(from, walk.grid.width))
    .find((jump) => key(jump.to) === to);
  if (!edge) throw new Error("A found jump has no jump edge");
  rolls.push({ kind: "jump", target: edge.target });
  stride.used += 2;
}

function rollsAlong({ walk, first, end }: Leg): RollTarget[] {
  const stride: Stride = { walk, rolls: [], from: walk.start, used: 0, dodged: false };
  const { landing, ballKey } = walk.rules;
  for (const step of walk.trail.subarray(first, end)) {
    const to = landedOn(step);
    if (step < 0) jumpRolls(stride, to);
    else stepRolls(stride, to);
    if (to === ballKey)
      stride.rolls.push({ kind: landing.kind, target: landing.target });
    stride.from = to;
  }
  return stride.rolls;
}

export class FoundRoute implements Leg, Route {
  readonly walk: Walk;
  readonly to: Square;
  readonly squares: number;
  readonly first: number;
  readonly end: number;
  readonly certain: boolean;
  readonly base: FoundRoute | null;
  private readonly rerolls: Rerolls;
  private foundPath: Square[] | null = null;
  private foundRolls: RollTarget[] | null = null;
  private found: Chance = -1;

  constructor(leg: Leg, rerolls: Rerolls, base: FoundRoute | null = null) {
    this.walk = leg.walk;
    this.to = leg.to;
    this.squares = leg.squares;
    this.first = leg.first;
    this.end = leg.end;
    this.certain = leg.certain;
    this.rerolls = rerolls;
    this.base = base;
  }

  get path(): Square[] {
    if (this.base) return this.base.path;
    this.foundPath ??= pathAlong(this);
    return this.foundPath;
  }

  get rolls(): RollTarget[] {
    if (this.base) return this.base.rolls;
    this.foundRolls ??= this.certain ? NO_ROLLS : rollsAlong(this);
    return this.foundRolls;
  }

  get chance(): Chance {
    if (this.found < 0)
      this.found = this.certain ? CERTAIN : chainWith(this.rolls, this.rerolls);
    return this.found;
  }
}

export const jumps = ({ walk, first, end }: Leg): boolean =>
  walk.trail.subarray(first, end).some((step) => step < 0);

export const withRerolls = (route: FoundRoute, rerolls: Rerolls): FoundRoute =>
  route.certain ? route : new FoundRoute(route, rerolls, route.base ?? route);
