import { PlayerStatus, hasTackleZone } from "../../types/Player";
import { mayJumpAnything, pushBackSquares } from "../../game/rules/jump";
import { hasTail, jumpTargetFor, markingPlayers } from "../../game/rules/rollPreview";
import { d6 } from "./chance";
import {
  type Board,
  type FieldPlayer,
  type Square,
  key,
  neighbours,
  onPitch,
} from "./board";

export interface JumpEdge {
  to: Square;
  target: number;
  clear: number;
}

const DOWNED: ReadonlySet<PlayerStatus> = new Set([
  PlayerStatus.PRONE,
  PlayerStatus.STUNNED,
]);

function jumpable(board: Board, player: FieldPlayer): (over: Square) => boolean {
  if (mayJumpAnything(player)) return () => true;
  return (over) => {
    const lying = board.occupant[key(over)];
    return lying !== undefined && DOWNED.has(lying.status);
  };
}

const marked = new WeakMap<readonly FieldPlayer[], ReadonlyMap<number, number>>();

function marksOf(opponents: readonly FieldPlayer[]): ReadonlyMap<number, number> {
  const known = marked.get(opponents);
  if (known) return known;
  const marks = new Map<number, number>();
  for (const opponent of opponents) {
    if (!hasTackleZone(opponent)) continue;
    for (const at of neighbours(opponent.gridPosition))
      marks.set(key(at), (marks.get(key(at)) ?? 0) + 1);
  }
  marked.set(opponents, marks);
  return marks;
}

const squaresBeyond = (board: Board, player: FieldPlayer, from: Square): Square[] =>
  neighbours(from)
    .filter(jumpable(board, player))
    .flatMap((over) => pushBackSquares(from, over))
    .filter((to) => onPitch(to) && board.occupant[key(to)] === undefined);

function edgesFrom(
  board: Board,
  player: FieldPlayer,
  { from, dives }: { from: Square; dives: boolean }
): JumpEdge[] {
  const landings = marksOf(board.theirs);
  const markers = markingPlayers(from, board.theirs);
  const leaving = { leaving: markers.length, tail: hasTail(markers) };
  const out = new Map<number, JumpEdge>();
  for (const to of squaresBeyond(board, player, from)) {
    const cell = key(to);
    if (out.has(cell)) continue;
    const marks = { ...leaving, landing: landings.get(cell) ?? 0 };
    const target = jumpTargetFor(player, marks);
    const clear = d6(dives ? jumpTargetFor(player, marks, -2) : target);
    out.set(cell, { to, target, clear });
  }
  return [...out.values()];
}

export function takeoffSquares(board: Board, player: FieldPlayer): Uint8Array {
  const takeoff = new Uint8Array(board.occupant.length);
  if (mayJumpAnything(player)) return takeoff.fill(1);
  for (const lying of board.occupant)
    if (lying !== undefined && DOWNED.has(lying.status))
      for (const at of neighbours(lying.gridPosition)) takeoff[key(at)] = 1;
  return takeoff;
}

const NO_EDGES: readonly JumpEdge[] = [];

export const noJumps = (): readonly JumpEdge[] => NO_EDGES;

export function jumpEdges(
  board: Board,
  player: FieldPlayer,
  dives?: Uint8Array
): (from: Square) => readonly JumpEdge[] {
  if (
    !mayJumpAnything(player) &&
    board.everyone.every(({ status }) => !DOWNED.has(status))
  )
    return noJumps;
  const known = new Map<number, JumpEdge[]>();
  return (from) => {
    const cell = key(from);
    let edges = known.get(cell);
    if (!edges) known.set(cell, (edges = edgesFrom(board, player, { from, dives: dives?.[cell] === 1 })));
    return edges;
  };
}
