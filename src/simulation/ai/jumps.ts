import { PlayerStatus } from "../../types/Player";
import { mayJumpAnything, pushBackSquares } from "../../game/rules/jump";
import { jumpTarget } from "../../game/rules/rollPreview";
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

function edgesFrom(
  board: Board,
  player: FieldPlayer,
  { from, dives }: { from: Square; dives: boolean }
): JumpEdge[] {
  const mayJumpOver = jumpable(board, player);
  const out = new Map<number, JumpEdge>();
  for (const over of neighbours(from)) {
    if (!mayJumpOver(over)) continue;
    for (const to of pushBackSquares(from, over)) {
      const cell = key(to);
      if (out.has(cell) || !onPitch(to) || board.occupant[cell] !== undefined)
        continue;
      const jump = { player, from, to, opponents: board.theirs };
      const target = jumpTarget(jump);
      out.set(cell, { to, target, clear: d6(dives ? jumpTarget(jump, -2) : target) });
    }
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
