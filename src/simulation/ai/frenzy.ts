import { type Context } from "./activationContext";
import {
  type FieldPlayer,
  type Square,
  carriedBy,
  key,
  projectBoard,
  toGoal,
} from "./board";
import { projectedBlock } from "./blockStrength";

export function frenzyPrice(
  { board, w }: Context,
  attackerId: string,
  defender: FieldPlayer
): (square: Square) => number {
  const attacker = board.everyone.find((p) => p.id === attackerId);
  if (!attacker) return () => 0;
  const follow = defender.gridPosition;
  const holding = carriedBy(board, attacker);
  if (holding && toGoal(board, follow, attacker.teamId) === 0) return () => 0;
  const blitz = board.gs.getState().activePlayer?.action === "blitz";
  const gain = carriedBy(board, defender) ? w.carrierKnockdown : w.knockdown;
  const loss = w.turnoverBase + w.ownDown + (holding ? w.ballLoss : 0);
  const sign = attacker.teamId === board.us ? 1 : -1;
  return (at) => {
    if (board.occupant[key(at)]) return 0;
    const moved = projectBoard(board, [
      { player: attacker, at: follow },
      { player: defender, at },
    ]);
    const odds = projectedBlock(moved, {
      attacker: { ...attacker, gridPosition: follow },
      defender: { ...defender, gridPosition: at },
      blitz,
    });
    const reward = odds.knockdown * gain + odds.strip * w.ballLoss;
    return sign * (reward - odds.attackerDown * loss);
  };
}
