import { type Player, PlayerStatus } from "../../types/Player";
import { JUMP_COST, legalJumpTargets, mayJumpAnything } from "../rules/jump";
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

function takeoffSquares({ player, others }: JumpSearch, grid: ReachGrid): Uint8Array {
  if (mayJumpAnything(player)) return new Uint8Array(grid.cells).fill(1);
  const downed = cellsOf(grid, others.filter((p) => p.status !== PlayerStatus.ACTIVE));
  const takeoff = new Uint8Array(grid.cells);
  for (let cell = 0; cell < grid.cells; cell++) {
    if (downed[cell] !== 1) continue;
    const nexts = around(grid, cell);
    for (const next of nexts) takeoff[next] = 1;
  }
  return takeoff;
}

function settle(flood: Flood, cell: number, cost: number): void {
  const known = flood.costs[cell] ?? UNSEEN;
  if (cost > flood.allowance || known <= cost) return;
  if (known === UNSEEN) flood.order.push(cell);
  flood.costs[cell] = cost;
  (flood.buckets[cost] ??= []).push(cell);
}

function expand(flood: Flood, cell: number, cost: number): void {
  const { grid, blocked, search } = flood;
  const nexts = around(grid, cell);
  for (const next of nexts)
    if (blocked[next] !== 1) settle(flood, next, cost + 1);
  if (flood.takeoff[cell] !== 1) return;
  const from = squareOf(cell, grid.width);
  const jumps = legalJumpTargets(search.player, from, search.others);
  for (const { dest } of jumps)
    settle(flood, dest.y * grid.width + dest.x, cost + JUMP_COST);
}

export function reachWithJumps(search: JumpSearch): ReachableSquare[] {
  const grid = reachGrid();
  const start = search.start.y * grid.width + search.start.x;
  const flood: Flood = {
    search,
    grid,
    allowance: moveAllowance(search.player),
    blocked: cellsOf(grid, search.others),
    takeoff: takeoffSquares(search, grid),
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
