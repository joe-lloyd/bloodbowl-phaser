import { interceptTarget } from "../../game/rules/rollPreview";
import type { Context } from "./activationContext";
import { type Square, distance, standing } from "./board";
import { d6 } from "./chance";

function offLine(p: Square, a: Square, b: Square): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
    : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function notIntercepted(c: Context, from: Square, to: Square): number {
  const { board } = c;

  return board.theirs
    .filter(
      (o) =>
        standing(o) &&
        offLine(o.gridPosition, from, to) <= 1 &&
        distance(o.gridPosition, from) > 0
    )
    .reduce(
      (p, o) =>
        p * (1 - d6(interceptTarget(o, -3, board.ours, board.gs.getState()))),
      1
    );
}
