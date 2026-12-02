import { type FieldPlayer as Player } from "./board";
import { type Player as RosterPlayer, PlayerStatus } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { rushAllowance, standUpCost } from "../../game/skills/movement";
import { withDriveModifiers } from "../../game/kickoff/driveEffects";
import { RECKLESS_CROSSING_TARGET } from "../../game/rules/barricades";
import { type Board, type Square, key } from "./board";
import { type Chance, type RollTarget, d6, rerollsFor } from "./chance";
import { noJumps } from "./jumps";
import {
  FIRST_DODGE,
  MARK_ROWS,
  MAX_STEPS,
  type RouteGrid,
  type SquareRules,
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
}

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

function stepChance(pass: Pass, cell: number, edge: number): number {
  const { rules } = pass.plan;
  const { crossing, ends } = pass.grid;
  const next = ends[edge] ?? 0;
  let chance = pass.rush;
  if (crossing[edge] === 1) chance *= RECKLESS_CHANCE;
  if (rules.leaves[cell] === 1) {
    const row =
      (pass.k === 0 ? FIRST_DODGE : 0) +
      (rules.leaving[cell] ?? 0) * MARK_ROWS +
      (rules.boardMarks[next] ?? 0);
    chance *= rules.dodgeChances[row] ?? 0;
  }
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
  for (const { to, target } of edges) {
    const next = key(to);
    if (rules.otherBalls.has(next)) continue;
    const landing = next === rules.ballKey ? rules.landing.chance : 1;
    const q = p * rushes * d6(target) * landing;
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

function relaxRow(pass: Pass): void {
  const { plan, grid, k } = pass;
  const { rules, steps } = plan;
  const jumping = rules.jumps !== noJumps && k + 2 <= steps;
  for (let cell = 0; cell < grid.cells; cell++) {
    const p = grid.best[k * grid.cells + cell] ?? -1;
    if (p < 0 || (cell === rules.ballKey && k > 0)) continue;
    relaxWalks(pass, cell, p);
    if (jumping && rules.takeoff[cell] === 1) relaxJumps(pass, cell, p);
  }
}

function spread(plan: Plan, grid: RouteGrid): void {
  grid.best.fill(-1, 0, (plan.steps + 1) * grid.cells);
  grid.best[plan.start] = 1;
  const pass: Pass = { plan, grid, k: 0, rush: 1 };
  for (let k = 0; k < plan.steps; k++) {
    pass.k = k;
    pass.rush = k >= plan.normal ? plan.rules.rush.chance : 1;
    relaxRow(pass);
  }
}

function bestStepCount(grid: RouteGrid, cell: number, steps: number): number {
  let bestK = -1;
  let top = 0;
  for (let k = 1; k <= steps; k++) {
    const p = grid.best[k * grid.cells + cell] ?? -1;
    if (p <= top) continue;
    bestK = k;
    top = p + 1e-9;
  }
  return bestK;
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
    const squares = bestStepCount(grid, cell, plan.steps);
    if (squares < 0) continue;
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

export function rolledNothingFrom(board: Board, player: Player, from: number): boolean {
  const rules = squareRules(board, player, false);
  const [normal] = movesLeft(board, player, -1);
  const walk: Walk = {
    rules,
    grid: routeGrid(),
    start: from,
    normal,
    trail: Int32Array.of(key(player.gridPosition)),
  };
  const leg = { walk, to: player.gridPosition, squares: 1, first: 0, end: 1, certain: false };
  return new FoundRoute(leg, rules.rerolls).rolls.length === 0;
}

export function routeAlong(
  board: Board,
  player: Player,
  { stored, after }: { stored: FoundRoute; after: number }
): FoundRoute | null {
  const rest = stored.walk.trail.subarray(after, stored.end);
  const [normal, rushes] = movesLeft(board, player);
  if (rest.length === 0 || rest.some((step) => step < 0)) return null;
  if (rest.length > Math.min(MAX_STEPS, normal + rushes)) return null;
  const rules = squareRules(board, player, false);
  const walk: Walk = {
    rules,
    grid: routeGrid(),
    start: key(player.gridPosition),
    normal,
    trail: stored.walk.trail,
  };
  const leg = { walk, to: stored.to, squares: rest.length, first: after, end: stored.end };
  const route = new FoundRoute({ ...leg, certain: false }, rules.rerolls);
  return route.rolls.length > 0
    ? route
    : new FoundRoute({ ...leg, certain: true }, rules.rerolls);
}
