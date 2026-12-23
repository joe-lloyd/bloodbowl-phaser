import { type Board, type FieldPlayer, type Square, key } from "./board";

type Places = Map<number, FieldPlayer>;

const copies = new WeakMap<Board, Map<FieldPlayer, Places>>();

function placesOf(board: Board, player: FieldPlayer): Places {
  const players = copies.get(board) ?? new Map<FieldPlayer, Places>();
  copies.set(board, players);
  const places = players.get(player) ?? new Map<number, FieldPlayer>();
  players.set(player, places);
  return places;
}

export function movedTo(board: Board, player: FieldPlayer, at: Square): FieldPlayer {
  const places = placesOf(board, player);
  const cell = key(at);
  let moved = places.get(cell);
  if (!moved) places.set(cell, (moved = { ...player, gridPosition: at }));
  return moved;
}
