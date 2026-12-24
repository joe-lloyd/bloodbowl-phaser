import { RECKLESS_CROSSING_TARGET } from "../../game/rules/barricades";
import { type Square, key } from "./board";
import { type Chance, type Outcome, type RollTarget, type Rerolls, chainOutcome, d6 } from "./chance";
import {
  FIRST_DODGE,
  MARK_ROWS,
  type RouteGrid,
  type SquareRules,
  movementCheck,
  dodgeClear,
  squareAt,
} from "./routeRules";
import type { Route } from "./routes";

export interface Walk {
  rules: SquareRules;
  grid: RouteGrid;
  start: number;
  normal: number;
  parents: Int32Array;
}

export interface Leg {
  readonly walk: Walk;
  readonly to: Square;
  readonly squares: number;
  readonly slot: number;
  readonly certain: boolean;
}

function trailOf({ walk, slot }: Leg): number[] {
  const { parents, grid: { cells } } = walk;
  const trail: number[] = [];
  let cell = slot % cells;
  let k = Math.floor(slot / cells);
  while (k > 0) {
    const from = parents[k * cells + cell] ?? 0;
    const jump = from < 0;
    trail.push(jump ? -(cell + 1) : cell);
    cell = jump ? -from - 1 : from;
    k -= jump ? 2 : 1;
  }
  return trail.reverse();
}

const NO_ROLLS: RollTarget[] = [];

const landedOn = (step: number): number => (step < 0 ? -step - 1 : step);

const pathAlong = (walk: Walk, trail: readonly number[]): Square[] =>
  trail.map((step) => squareAt(landedOn(step), walk.grid.width));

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
  movement: movementCheck(rules, d6(rules.rush.target)),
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
    movement: movementCheck(rules, dodgeClear(rules, stride.from, row), { from: stride.from }),
    target: rules.dodgeTargets[row] ?? 7,
    ...(rules.tackled[stride.from] === 1 && { noSkillReroll: true as const }),
  };
}

function stepRolls(stride: Stride, to: number): void {
  const { walk, rolls, from } = stride;
  if (stride.used >= walk.normal) rolls.push(rushRoll(walk));
  if (walk.rules.marks.getUint8(from) > 0) {
    rolls.push(dodgeRoll(stride, to));
    stride.dodged = true;
  }
  if (crosses(walk.grid, from, to))
    rolls.push({
      kind: "barricade",
      target: RECKLESS_CROSSING_TARGET,
      movement: movementCheck(walk.rules, d6(RECKLESS_CROSSING_TARGET)),
    });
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
  rolls.push({
    kind: "jump",
    target: edge.target,
    movement: movementCheck(walk.rules, edge.clear, { from, jump: true }),
  });
  stride.used += 2;
}

function rollsAlong(walk: Walk, trail: readonly number[]): RollTarget[] {
  const stride: Stride = { walk, rolls: [], from: walk.start, used: 0, dodged: false };
  const { landing, ballKey } = walk.rules;
  for (const step of trail) {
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
  readonly slot: number;
  readonly certain: boolean;
  readonly base: FoundRoute | null;
  private readonly rerolls: Rerolls;
  private foundTrail: number[] | null = null;
  private foundPath: Square[] | null = null;
  private foundRolls: RollTarget[] | null = null;
  private found: Outcome | null = null;

  constructor(leg: Leg, rerolls: Rerolls, base: FoundRoute | null = null) {
    this.walk = leg.walk;
    this.to = leg.to;
    this.squares = leg.squares;
    this.slot = leg.slot;
    this.certain = leg.certain;
    this.rerolls = rerolls;
    this.base = base;
  }

  get trail(): readonly number[] {
    if (this.base) return this.base.trail;
    this.foundTrail ??= trailOf(this);
    return this.foundTrail;
  }

  get path(): Square[] {
    if (this.base) return this.base.path;
    this.foundPath ??= pathAlong(this.walk, this.trail);
    return this.foundPath;
  }

  get rolls(): RollTarget[] {
    if (this.base) return this.base.rolls;
    this.foundRolls ??= this.certain ? NO_ROLLS : rollsAlong(this.walk, this.trail);
    return this.foundRolls;
  }

  private get outcome(): Outcome {
    this.found ??= chainOutcome(this.rolls, this.rerolls);
    return this.found;
  }

  get chance(): Chance {
    return this.certain ? 1 : this.outcome.success;
  }

  get stopped(): Chance {
    return this.certain ? 0 : this.outcome.held;
  }
}

export const jumps = ({ trail }: FoundRoute): boolean =>
  trail.some((step) => step < 0);

export const withRerolls = (route: FoundRoute, rerolls: Rerolls): FoundRoute =>
  route.certain ? route : new FoundRoute(route, rerolls, route.base ?? route);

export function squaresBeforeDice(route: Route): number {
  if (!(route instanceof FoundRoute)) return 0;
  const { rules, grid, start, normal } = route.walk;
  let from = start;
  let open = 0;
  for (const to of route.trail) {
    const jumps = to < 0;
    const rushes = open >= normal;
    const dodges = rules.marks.getUint8(from) > 0;
    if (jumps || rushes || dodges || to === rules.ballKey || crosses(grid, from, to)) break;
    open++;
    from = to;
  }
  return open;
}
