import type { PadHeading } from "../../types/gameEvents/pad";

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const SIDESTEP_COST = 3;
const OFF_CENTRE_COST = 0.1;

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

function gapTo(from: Box, to: Box, heading: PadHeading): number {
  if (heading.x === 0) return Math.max(0, heading.y > 0 ? to.top - from.bottom : from.top - to.bottom);
  return Math.max(0, heading.x > 0 ? to.left - from.right : from.left - to.right);
}

function costOf(from: Box, to: Box, heading: PadHeading): number {
  const start = centre(from);
  const end = centre(to);
  const ahead = (end.x - start.x) * heading.x + (end.y - start.y) * heading.y;
  const reach = heading.x === 0 ? from.bottom - start.y : from.right - start.x;
  if (ahead <= reach) return Infinity;
  const offCentre = Math.abs(heading.x === 0 ? end.x - start.x : end.y - start.y);
  return gapTo(from, to, heading) + SIDESTEP_COST * sidestep(from, to, heading) + OFF_CENTRE_COST * offCentre;
}

function isBeside(from: Box, to: Box, heading: PadHeading): boolean {
  const start = centre(from);
  if (heading.x === 0) return heading.y > 0 ? to.top < start.y : to.bottom > start.y;
  return heading.x > 0 ? to.left < start.x : to.right > start.x;
}

function costInside(from: Box, to: Box, heading: PadHeading): number {
  const inside =
    to.left >= from.left &&
    to.right <= from.right &&
    to.top >= from.top &&
    to.bottom <= from.bottom;
  const start = centre(from);
  const end = centre(to);
  const ahead = (end.x - start.x) * heading.x + (end.y - start.y) * heading.y;
  return inside && ahead > 0 ? ahead : Infinity;
}

function cheapest(costs: readonly number[]): number | null {
  const best = Math.min(...costs);
  return Number.isFinite(best) ? costs.indexOf(best) : null;
}

export function nearestBox(
  from: Box,
  boxes: readonly Box[],
  heading: PadHeading
): number | null {
  const costs = boxes.map((box) => costOf(from, box, heading));
  const outside = cheapest(
    costs.map((cost, index) => {
      const box = boxes[index];
      return box && isBeside(from, box, heading) ? Infinity : cost;
    })
  );
  const next = outside === null ? undefined : boxes[outside];
  if (next && sidestep(from, next, heading) === 0) return outside;
  const inside = cheapest(boxes.map((box) => costInside(from, box, heading)));
  return inside ?? outside ?? cheapest(costs);
}
