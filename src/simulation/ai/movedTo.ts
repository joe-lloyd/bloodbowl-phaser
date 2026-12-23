import { type Board, type FieldPlayer, type Square, key } from "./board";

const copies = new WeakMap<Board, Map<FieldPlayer, Map<number, FieldPlayer>>>();

export function movedTo(board: Board, player: FieldPlayer, at: Square): FieldPlayer {
  let players = copies.get(board);
  if (!players) copies.set(board, (players = new Map()));
  let places = players.get(player);
  if (!places) players.set(player, (places = new Map()));
  const cell = key(at);
  let moved = places.get(cell);
  if (!moved) places.set(cell, (moved = { ...player, gridPosition: at }));
  return moved;
}
