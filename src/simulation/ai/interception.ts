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
  interceptors: readonly FieldPlayer[];
  odds: (interceptor: FieldPlayer) => number;
}

export function laneOdds(lane: Lane, from: Square, to: Square): number {
  return lane.interceptors
    .filter(
      (o) =>
        standing(o) &&
        offLine(o.gridPosition, from, to) <= 1 &&
        distance(o.gridPosition, from) > 0
    )
    .reduce((p, o) => p * (1 - lane.odds(o)), 1);
}

export const interceptOdds =
  (passers: FieldPlayer[], state: GameState) => (interceptor: FieldPlayer) =>
    d6(interceptTarget(interceptor, -3, passers, state));

export const notIntercepted = (c: Context, from: Square, to: Square): number =>
  laneOdds(
    {
      interceptors: c.board.theirs,
      odds: interceptOdds(c.board.ours, c.board.gs.getState()),
    },
    from,
    to
  );
