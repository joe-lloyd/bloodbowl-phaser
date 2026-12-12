import { type FieldPlayer as Player } from "./board";
import { type Player as RosterPlayer, PlayerStatus } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { rushAllowance, standUpCost } from "../../game/skills/movement";
import { withDriveModifiers } from "../../game/kickoff/driveEffects";
import { RECKLESS_CROSSING_TARGET } from "../../game/rules/barricades";
import { type Board, type Square, key } from "./board";
import { type Chance, type RollTarget, rerollsFor } from "./chance";
import { noJumps } from "./jumps";
import {
  FIRST_DODGE,
  MARK_ROWS,
  MAX_STEPS,
  type RouteGrid,
  type SquareRules,
  keptFeet,
  dodgeClear,
  routeGrid,
  squareAt,
  squareRules,
} from "./routeRules";
import { FoundRoute, type Walk, jumps, withRerolls } from "./foundRoute";

export interface Route {
  to: Square;

  path: Square[];
  squares: number;
  rolls: RollTarget[];
  chance: Chance;
  stopped?: Chance;
}

export const fallRisk = (route: Pick<Route, "chance" | "stopped">): Chance =>
  Math.max(0, 1 - route.chance - (route.stopped ?? 0));

export function movesLeft(
  board: Board,
  player: RosterPlayer,
  extraUsed = 0
): [number, number] {
  const fielded = withDriveModifiers(player, board.gs.getState());
  let used = board.gs.getMovementUsed(player.id) + extraUsed;
  if (player.status === PlayerStatus.PRONE) used += standUpCost(fielded);
  const ma = fielded.stats.MA;
  const rushes = rushAllowance(fielded) - Math.max(0, used - ma);
  return [Math.max(0, ma - used), Math.max(0, rushes)];
}

const RECKLESS_CHANCE = (7 - RECKLESS_CROSSING_TARGET) / 6;

interface Plan {
  rules: SquareRules;
  start: number;
  steps: number;
  normal: number;
}

interface Pass {
  plan: Plan;
  grid: RouteGrid;
  k: number;
  rush: number;
}

function dodgeChance(pass: Pass, cell: number, next: number): Chance {
  const { rules } = pass.plan;
  const row =
    (pass.k === 0 ? FIRST_DODGE : 0) +
    (rules.leaving[cell] ?? 0) * MARK_ROWS +
    (rules.boardMarks[next] ?? 0);
  const clear = dodgeClear(rules, cell, row);
  if (!rules.grip) return keptFeet(clear, rules.steady);
  return (1 - (rules.grip[cell] ?? 0)) * keptFeet(clear, rules.steady);
}

function stepChance(pass: Pass, cell: number, edge: number): number {
  const { rules } = pass.plan;
  const { crossing, ends } = pass.grid;
  const next = ends[edge] ?? 0;
  let chance = pass.rush;
  if (crossing[edge] === 1) chance *= keptFeet(RECKLESS_CHANCE, rules.steady);
  if (rules.marks.getUint8(cell) > 0) chance *= dodgeChance(pass, cell, next);
  if (next === rules.ballKey) chance *= rules.landing.chance;
  return chance;
}

function relaxWalks(pass: Pass, cell: number, p: number): void {
  const { best, parent, blocked, starts, ends, cells } = pass.grid;
  const row = (pass.k + 1) * cells;
  const last = starts[cell + 1] ?? 0;
  for (let edge = starts[cell] ?? 0; edge < last; edge++) {
    const next = ends[edge] ?? 0;
    if (blocked[next] === 1) continue;
    const q = p * stepChance(pass, cell, edge);
    if (!(q > (best[row + next] ?? 0))) continue;
    best[row + next] = q;
    parent[row + next] = cell;
  }
}

const rushesAt = (k: number, normal: number, rush: number) =>
  (k >= normal ? rush : 1) * (k + 1 >= normal ? rush : 1);

function relaxJumps(pass: Pass, cell: number, p: number): void {
  const { plan, grid } = pass;
  const { rules } = plan;
  const rushes = rushesAt(pass.k, plan.normal, rules.rush.chance);
  const row = (pass.k + 2) * grid.cells;
  const edges = rules.jumps(squareAt(cell, grid.width));
  const free = 1 - (rules.jumpGrip?.[cell] ?? 0);
  for (const { to, clear } of edges) {
    const next = key(to);
    if (rules.otherBalls.has(next)) continue;
    const landing = next === rules.ballKey ? rules.landing.chance : 1;
    const q = p * rushes * free * keptFeet(clear, rules.steady, true) * landing;
    if (!(q > (grid.best[row + next] ?? 0))) continue;
    grid.best[row + next] = q;
    grid.parent[row + next] = -(cell + 1);
  }
}

function blockSquares(board: Board, rules: SquareRules, grid: RouteGrid): void {
  for (let cell = 0; cell < grid.cells; cell++)
    grid.blocked[cell] = board.occupant[cell] === undefined ? 0 : 1;
  for (const cell of rules.otherBalls) grid.blocked[cell] = 1;
}

function improvesRoute({ grid, k }: Pass, cell: number, chance: number): boolean {
  if (chance <= 0) return false;
  const steps = grid.bestSteps[cell] ?? 0;
  const earlier = grid.best[steps * grid.cells + cell] ?? 0;
  if (steps === 0 || chance > earlier + 1e-9) grid.bestSteps[cell] = k;
  return steps === 0 || chance > earlier;
}

function relaxRow(pass: Pass): void {
  const { plan, grid, k } = pass;
  const { rules, steps } = plan;
  const jumping = rules.jumps !== noJumps && k + 2 <= steps;
  for (let cell = 0; cell < grid.cells; cell++) {
    const p = grid.best[k * grid.cells + cell] ?? -1;
    if (!improvesRoute(pass, cell, p)) continue;
    if (k === steps || (cell === rules.ballKey && k > 0)) continue;
    relaxWalks(pass, cell, p);
    if (jumping && rules.takeoff[cell] === 1) relaxJumps(pass, cell, p);
  }
}

function spread(plan: Plan, grid: RouteGrid): void {
  grid.best.fill(-1, 0, (plan.steps + 1) * grid.cells);
  grid.bestSteps.fill(0);
  grid.best[plan.start] = 1;
  const pass: Pass = { plan, grid, k: 0, rush: 1 };
  for (let k = 0; k <= plan.steps; k++) {
    pass.k = k;
    pass.rush = k >= plan.normal ? plan.rules.rush.chance : 1;
    relaxRow(pass);
  }
}

function traceBack(grid: RouteGrid, slot: number, at: number): number {
  const { trail, parent, cells } = grid;
  let length = 0;
  for (let k = Math.floor(slot / cells), c = slot % cells; k > 0; length++) {
    const from = parent[k * cells + c] ?? 0;
    const jump = from < 0;
    trail[at + length] = jump ? -(c + 1) : c;
    c = jump ? -from - 1 : from;
    k -= jump ? 2 : 1;
  }
  trail.subarray(at, at + length).reverse();
  return length;
}

function searchRoutes(board: Board, plan: Plan): Map<number, FoundRoute> {
  const grid = routeGrid();
  blockSquares(board, plan.rules, grid);
  spread(plan, grid);
  const { rules, start, normal } = plan;
  const walk: Walk = { rules, grid, start, normal, trail: grid.trail };
  const routes = new Map<number, FoundRoute>();
  let at = 0;
  for (let cell = 0; cell < grid.cells; cell++) {
    if (cell === plan.start) continue;
    const squares = grid.bestSteps[cell] ?? 0;
    if (squares === 0) continue;
    const slot = squares * grid.cells + cell;
    const end = at + traceBack(grid, slot, at);
    const to = squareAt(cell, grid.width);
    const certain = grid.best[slot] === 1;
    routes.set(cell, new FoundRoute({ walk, to, squares, first: at, end, certain }, plan.rules.rerolls));
    at = end;
  }
  walk.trail = grid.trail.slice(0, at);
  return routes;
}

const WALK_REROLLS = [SkillType.DODGE, SkillType.SURE_FEET] as const;

const mayRerollWalk = (board: Board, player: Player) =>
  WALK_REROLLS.some(
    (skill) =>
      hasSkill(player.skills, skill) &&
      board.gs.getRerollArbiter().skillRerollAvailable(player, skill)
  );

interface RoutesForArgs {
  board: Board;
  player: Player;
  securing?: boolean;
  extraUsed?: number;
}

export function routesFor({
  board,
  player,
  securing = false,
  extraUsed = 0,
}: RoutesForArgs): Map<number, FoundRoute> {
  const [normal, rushes] = movesLeft(board, player, extraUsed);
  const plan: Plan = {
    rules: squareRules(board, player, securing),
    start: key(player.gridPosition),
    steps: Math.min(MAX_STEPS, normal + rushes),
    normal,
  };
  const routes = searchRoutes(board, plan);
  if (!mayRerollWalk(board, player)) return routes;
  const jumping = [...routes].filter(([, route]) => jumps(route));
  if (jumping.length === 0) return routes;
  const walks = searchRoutes(board, {
    ...plan,
    rules: { ...plan.rules, jumps: noJumps },
  });
  for (const [cell, route] of jumping) {
    const walk = walks.get(cell);
    if (walk && walk.chance >= route.chance) routes.set(cell, walk);
  }
  return routes;
}

export function withTeamReroll(
  routes: ReadonlyMap<number, FoundRoute>,
  player: RosterPlayer,
  available?: (skill: SkillType) => boolean
): Map<number, FoundRoute> {
  const rerolls = rerollsFor({ player, teamReroll: true, available });
  const out = new Map<number, FoundRoute>();
  for (const [cell, route] of routes) out.set(cell, withRerolls(route, rerolls));
  return out;
}
