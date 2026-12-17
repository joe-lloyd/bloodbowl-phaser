import type { PitchLayout, Square } from "../variants/pitchLayouts";
import type { BoardPoint } from "./sidelineRoutes";

export type Terrain = Pick<PitchLayout, "cols" | "rows" | "obstacles" | "barricades">;

const CLEARANCE = 0.3;
const SAMPLE = 0.05;
const DIAGONAL = Math.SQRT2;

function isBlocked(terrain: Terrain, square: Square): boolean {
  return terrain.obstacles.some((o) => o.x === square.x && o.y === square.y);
}

function crossesBarricade(terrain: Terrain, from: BoardPoint, to: BoardPoint): boolean {
  return terrain.barricades.some(({ afterColumn, rows }) => {
    const line = afterColumn + 1;
    if ((from.x - line) * (to.x - line) > 0 || from.x === to.x) return false;
    const y = from.y + ((to.y - from.y) * (line - from.x)) / (to.x - from.x);
    return y > rows.min - CLEARANCE && y < rows.max + 1 + CLEARANCE;
  });
}

function pointClear(terrain: Terrain, point: BoardPoint): boolean {
  return [-CLEARANCE, CLEARANCE].every((dx) =>
    [-CLEARANCE, CLEARANCE].every(
      (dy) => !isBlocked(terrain, { x: Math.floor(point.x + dx), y: Math.floor(point.y + dy) })
    )
  );
}

export function segmentClear(terrain: Terrain, from: BoardPoint, to: BoardPoint): boolean {
  if (crossesBarricade(terrain, from, to)) return false;
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / SAMPLE));
  for (let step = 0; step <= steps; step++) {
    const t = step / steps;
    if (!pointClear(terrain, { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })) return false;
  }
  return true;
}

function centre(square: Square): BoardPoint {
  return { x: square.x + 0.5, y: square.y + 0.5 };
}

function inside(terrain: Terrain, square: Square): boolean {
  return square.x >= 0 && square.y >= 0 && square.x < terrain.cols && square.y < terrain.rows;
}

function canStep(terrain: Terrain, from: Square, to: Square): boolean {
  if (!inside(terrain, to) || isBlocked(terrain, to)) return false;
  const corners = [
    { x: to.x, y: from.y },
    { x: from.x, y: to.y },
  ];
  return corners.every(
    (corner) =>
      !isBlocked(terrain, corner) &&
      !crossesBarricade(terrain, centre(from), centre(corner)) &&
      !crossesBarricade(terrain, centre(corner), centre(to))
  );
}

const STEPS = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ dx, dy }))).filter(
  ({ dx, dy }) => dx !== 0 || dy !== 0
);

interface Search {
  terrain: Terrain;
  cost: Map<number, number>;
  previous: Map<number, Square>;
  open: Square[];
}

const keyOf = (terrain: Terrain, square: Square) => square.y * terrain.cols + square.x;

function relax(search: Search, square: Square): void {
  const { terrain, cost, previous, open } = search;
  const here = cost.get(keyOf(terrain, square)) ?? 0;
  for (const { dx, dy } of STEPS) {
    const next = { x: square.x + dx, y: square.y + dy };
    const total = here + (dx !== 0 && dy !== 0 ? DIAGONAL : 1);
    const key = keyOf(terrain, next);
    if (!canStep(terrain, square, next) || total >= (cost.get(key) ?? Infinity)) continue;
    cost.set(key, total);
    previous.set(key, square);
    open.push(next);
  }
}

function walkBack(search: Search, goal: Square): Square[] {
  const path = [goal];
  for (let at = search.previous.get(keyOf(search.terrain, goal)); at; at = search.previous.get(keyOf(search.terrain, at)))
    path.unshift(at);
  return path;
}

function shortestSquares(terrain: Terrain, start: Square, goal: Square): Square[] | null {
  const search: Search = { terrain, cost: new Map([[keyOf(terrain, start), 0]]), previous: new Map(), open: [start] };
  const costOf = (square: Square) => search.cost.get(keyOf(terrain, square)) ?? 0;
  for (let square = search.open.shift(); square; square = search.open.shift()) {
    if (square.x === goal.x && square.y === goal.y) return walkBack(search, square);
    relax(search, square);
    search.open.sort((a, b) => costOf(a) - costOf(b));
  }
  return null;
}

function pullString(terrain: Terrain, points: BoardPoint[]): BoardPoint[] {
  const kept: BoardPoint[] = [];
  let anchor = 0;
  while (anchor < points.length - 1) {
    let reach = anchor + 1;
    for (let far = points.length - 1; far > reach; far--) {
      const from = points[anchor];
      const to = points[far];
      if (from && to && segmentClear(terrain, from, to)) {
        reach = far;
        break;
      }
    }
    const point = points[reach];
    if (point) kept.push(point);
    anchor = reach;
  }
  return kept;
}

const squareOf = (point: BoardPoint, terrain: Terrain): Square => ({
  x: Math.min(terrain.cols - 1, Math.max(0, Math.floor(point.x))),
  y: Math.min(terrain.rows - 1, Math.max(0, Math.floor(point.y))),
});

export function detour(terrain: Terrain, from: BoardPoint, to: BoardPoint): BoardPoint[] | null {
  const squares = shortestSquares(terrain, squareOf(from, terrain), squareOf(to, terrain));
  if (!squares) return null;
  return pullString(terrain, [from, ...squares.slice(1, -1).map((square) => centre(square)), to]);
}
