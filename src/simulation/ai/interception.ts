import { interceptTarget } from "../../game/rules/rollPreview";
import type { GameState } from "../../types/GameState";
import type { Context } from "./activationContext";
import { type FieldPlayer, type Square, distance, standing } from "./board";
import { d6 } from "./chance";

function offLine(p: Square, a: Square, b: Square): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
    : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export interface Lane {
  passers: FieldPlayer[];
  interceptors: readonly FieldPlayer[];
  state: GameState;
}

export function laneOdds(lane: Lane, from: Square, to: Square): number {
  return lane.interceptors
    .filter(
      (o) =>
        standing(o) &&
        offLine(o.gridPosition, from, to) <= 1 &&
        distance(o.gridPosition, from) > 0
    )
    .reduce(
      (p, o) => p * (1 - d6(interceptTarget(o, -3, lane.passers, lane.state))),
      1
    );
}

export const notIntercepted = (c: Context, from: Square, to: Square): number =>
  laneOdds(
    {
      passers: c.board.ours,
      interceptors: c.board.theirs,
      state: c.board.gs.getState(),
    },
    from,
    to
  );
