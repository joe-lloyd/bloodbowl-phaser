import type { PadHeading } from "../../types/gameEvents/pad";

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const SIDESTEP_COST = 3;

export function cardinal({ x, y }: PadHeading): PadHeading {
  return { x: y === 0 ? x : 0, y };
}

const centre = (box: Box) => ({
  x: (box.left + box.right) / 2,
  y: (box.top + box.bottom) / 2,
});

function sidestep(from: Box, to: Box, heading: PadHeading): number {
  if (heading.x === 0)
    return Math.max(0, to.left - from.right, from.left - to.right);
  return Math.max(0, to.top - from.bottom, from.top - to.bottom);
}

function costOf(from: Box, to: Box, heading: PadHeading): number {
  const start = centre(from);
  const end = centre(to);
  const ahead = (end.x - start.x) * heading.x + (end.y - start.y) * heading.y;
  const reach = heading.x === 0 ? from.bottom - start.y : from.right - start.x;
  if (ahead <= reach) return Infinity;
  return ahead + SIDESTEP_COST * sidestep(from, to, heading);
}

export function nearestBox(
  from: Box,
  boxes: readonly Box[],
  heading: PadHeading
): number | null {
  const costs = boxes.map((box) => costOf(from, box, heading));
  const best = Math.min(...costs);
  return Number.isFinite(best) ? costs.indexOf(best) : null;
}
