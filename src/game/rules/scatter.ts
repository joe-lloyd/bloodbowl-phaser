import { isOnPitch } from "./pitchSquares";

interface Square {
  x: number;
  y: number;
}

const D8_STEPS: readonly Square[] = [
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: -1, y: 1 },
  { x: 0, y: 1 },
  { x: 1, y: 1 },
];

export const D8_DIRECTIONS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export function d8Step(direction: number): Square {
  const step = D8_STEPS[direction - 1];
  if (!step) throw new Error(`Invalid D8 direction: ${String(direction)}`);
  return step;
}

export function d8Offset(
  from: Square,
  direction: number,
  distance: number
): Square {
  const step = d8Step(direction);
  return { x: from.x + step.x * distance, y: from.y + step.y * distance };
}

export function scatterPath(
  from: Square,
  directions: readonly number[]
): Square[] {
  const path: Square[] = [];
  let at = from;
  for (const direction of directions) {
    at = d8Offset(at, direction, 1);
    path.push(at);
    if (!isOnPitch(at)) break;
  }
  return path;
}
