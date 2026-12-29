import type { PadHeading } from "../types/gameEvents/pad";

export interface Point {
  readonly x: number;
  readonly y: number;
}

const GROUND_TILT = 2;
const SIDESTEP_COST = 2.2;
const WIDEST_SIDESTEP = 1.8;

function diagonalSteps({ x, y }: PadHeading): Point {
  return { x: Math.sign(x + y), y: Math.sign(y - x) };
}

export function nextSquare(
  from: Point,
  heading: PadHeading,
  onBoard: (square: Point) => boolean
): Point | null {
  const step = diagonalSteps(heading);
  const straight = { x: from.x + step.x, y: from.y + step.y };
  if (onBoard(straight)) return straight;
  if (step.x === 0 || step.y === 0) return null;
  const along = [
    { x: from.x + step.x, y: from.y },
    { x: from.x, y: from.y + step.y },
  ];
  return along.find((square) => onBoard(square)) ?? null;
}

function costOf(from: Point, to: Point, heading: PadHeading): number {
  const length = Math.hypot(heading.x, heading.y);
  const way = { x: heading.x / length, y: heading.y / length };
  const dx = to.x - from.x;
  const dy = (to.y - from.y) * GROUND_TILT;
  const ahead = dx * way.x + dy * way.y;
  const aside = Math.abs(dy * way.x - dx * way.y);
  if (ahead < 1 || aside > ahead * WIDEST_SIDESTEP) return Infinity;
  return ahead + aside * SIDESTEP_COST;
}

export function nextStop<Stop extends { readonly at: Point }>(
  from: Point,
  heading: PadHeading,
  stops: readonly Stop[]
): Stop | null {
  const costs = stops.map(({ at }) => costOf(from, at, heading));
  const best = Math.min(...costs);
  return Number.isFinite(best) ? (stops[costs.indexOf(best)] ?? null) : null;
}
