import type { HeadlessGame } from "../../src/headless/HeadlessGame";

export async function declareAndMove(
  game: HeadlessGame,
  playerId: string,
  path: { x: number; y: number }[]
) {
  await game.execute({ type: "declare-action", playerId, action: "move" });
  return game.execute({ type: "move", playerId, path });
}
