import { type Player, PlayerStatus } from "../../types/Player";
import {
  JUMP_COST,
  legalJumpTargets,
  mayJumpAnything,
  pushBackSquares,
} from "../rules/jump";
import { isStandableSquare } from "../rules/pitchSquares";
import { moveAllowance } from "../skills/movement";
import { activeLayout } from "../variants/activeMatch";
import { type PitchLayout } from "../variants/pitchLayouts";
import { movementNeighbors, type MovementSquare } from "./movementSquares";

export type MoveReach = "walk" | "jump" | "step";

export type ReachableSquare = MovementSquare & { cost: number };

interface JumpSearch {
  player: Player;
  start: MovementSquare;
  others: Player[];
}

interface ReachGrid {
  width: number;
  cells: number;
  starts: Int32Array;
  ends: Int32Array;
}

const grids = new WeakMap<PitchLayout, ReachGrid>();

const squareOf = (cell: number, width: number): MovementSquare => ({
  x: cell % width,
  y: Math.floor(cell / width),
});

function reachGrid(): ReachGrid {
  const layout = activeLayout();
  const cached = grids.get(layout);
  if (cached) return cached;
  const width = layout.cols;
  const cells = width * layout.rows;
  const starts = new Int32Array(cells + 1);
  const ends: number[] = [];
  for (let cell = 0; cell < cells; cell++) {
    starts[cell] = ends.length;
    const nexts = movementNeighbors(squareOf(cell, width));
    for (const { x, y } of nexts) ends.push(y * width + x);
  }
  starts[cells] = ends.length;
  const grid = { width, cells, starts, ends: Int32Array.from(ends) };
  grids.set(layout, grid);
  return grid;
}

const around = (grid: ReachGrid, cell: number): Int32Array =>
  grid.ends.subarray(grid.starts[cell] ?? 0, grid.starts[cell + 1] ?? 0);

const UNSEEN = 0x7f_ff;

interface Flood {
  search: JumpSearch;
  grid: ReachGrid;
  allowance: number;
  blocked: Uint8Array;
  downed: readonly MovementSquare[];
  takeoff: Uint8Array;
  costs: Int16Array;
  order: number[];
  buckets: number[][];
}

function cellsOf(grid: ReachGrid, players: readonly Player[]): Uint8Array {
  const marked = new Uint8Array(grid.cells);
  for (const { gridPosition: at } of players)
    if (at) marked[at.y * grid.width + at.x] = 1;
  return marked;
}

const jumpable = ({ status }: Player) =>
  status === PlayerStatus.PRONE || status === PlayerStatus.STUNNED;

const downedSquares = (others: readonly Player[]): MovementSquare[] =>
  others.flatMap((p) => (jumpable(p) && p.gridPosition ? [p.gridPosition] : []));

function takeoffSquares(
  grid: ReachGrid,
  { player }: JumpSearch,
  downed: readonly MovementSquare[]
): Uint8Array {
  const takeoff = new Uint8Array(grid.cells);
  if (mayJumpAnything(player)) return takeoff.fill(1);
  for (const { x, y } of downed) {
    const nexts = around(grid, y * grid.width + x);
    for (const next of nexts) takeoff[next] = 1;
  }
  return takeoff;
}

const nextTo = (a: MovementSquare, b: MovementSquare) =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 1;

function landings(flood: Flood, from: MovementSquare): MovementSquare[] {
  const { search, grid, blocked, downed } = flood;
  if (mayJumpAnything(search.player))
    return legalJumpTargets(search.player, from, search.others).map(({ dest }) => dest);
  return downed
    .filter((over) => nextTo(over, from))
    .flatMap((over) => pushBackSquares(from, over))
    .filter((to) => isStandableSquare(to) && blocked[to.y * grid.width + to.x] !== 1);
}

function settle(flood: Flood, cell: number, cost: number): void {
  const known = flood.costs[cell] ?? UNSEEN;
  if (cost > flood.allowance || known <= cost) return;
  if (known === UNSEEN) flood.order.push(cell);
  flood.costs[cell] = cost;
  (flood.buckets[cost] ??= []).push(cell);
}

function expand(flood: Flood, cell: number, cost: number): void {
  const { grid, blocked } = flood;
  const nexts = around(grid, cell);
  for (const next of nexts)
    if (blocked[next] !== 1) settle(flood, next, cost + 1);
  if (flood.takeoff[cell] !== 1) return;
  const jumps = landings(flood, squareOf(cell, grid.width));
  for (const to of jumps)
    settle(flood, to.y * grid.width + to.x, cost + JUMP_COST);
}

export function reachWithJumps(search: JumpSearch): ReachableSquare[] {
  const grid = reachGrid();
  const start = search.start.y * grid.width + search.start.x;
  const downed = downedSquares(search.others);
  const flood: Flood = {
    search,
    grid,
    allowance: moveAllowance(search.player),
    blocked: cellsOf(grid, search.others),
    downed,
    takeoff: takeoffSquares(grid, search, downed),
    costs: new Int16Array(grid.cells).fill(UNSEEN),
    order: [],
    buckets: [],
  };
  settle(flood, start, 0);
  for (let cost = 0; cost < flood.allowance; cost++) {
    const frontier = flood.buckets[cost] ?? [];
    for (const cell of frontier)
      if (flood.costs[cell] === cost) expand(flood, cell, cost);
  }
  return flood.order.slice(1).map((cell) => ({
    ...squareOf(cell, grid.width),
    cost: flood.costs[cell] ?? UNSEEN,
  }));
}
