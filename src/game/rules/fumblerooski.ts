import { type GameState } from "../../types/GameState";
import { type Player } from "../../types/Player";
import { SkillType, hasSkill } from "../../types/Skills";
import { ballOnSquare } from "./balls";
import { isStandableSquare } from "./pitchSquares";

interface Square {
  x: number;
  y: number;
}

export function mayLeaveBall(state: GameState, player: Player): boolean {
  const active = state.activePlayer;
  return (
    active?.id === player.id &&
    active.action === "move" &&
    hasSkill(player.skills, SkillType.FUMBLEROOSKI) &&
    ballOnSquare(state, player.gridPosition)
  );
}

export function ballDropSquares(
  state: GameState,
  from: Square,
  occupied: (square: Square) => boolean
): Square[] {
  const squares: Square[] = [];
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) {
      const square = { x: from.x + dx, y: from.y + dy };
      const free = isStandableSquare(square) && !occupied(square) && !ballOnSquare(state, square);
      if ((dx !== 0 || dy !== 0) && free) squares.push(square);
    }
  return squares;
}
