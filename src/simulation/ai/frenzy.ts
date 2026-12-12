import { type Context } from "./activationContext";
import {
  type Board,
  type FieldPlayer,
  type Square,
  carriedBy,
  key,
  projectBoard,
  toGoal,
} from "./board";
import { projectedBlock } from "./blockStrength";
import { d6 } from "./chance";
import { rushTarget } from "./routeRules";
import { movesLeft } from "./routes";

function secondHitChance(board: Board, attacker: FieldPlayer): number {
  if (board.gs.getState().activePlayer?.action !== "blitz") return 1;
  const [normal, rushes] = movesLeft(board, attacker);
  if (normal > 0) return 1;
  return rushes > 0 ? d6(rushTarget(board, attacker)) : 0;
}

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
  const reach = secondHitChance(board, attacker);
  const blitz = board.gs.getState().activePlayer?.action === "blitz";
  const gain = carriedBy(board, defender) ? w.carrierKnockdown : w.knockdown;
  const loss = w.turnoverBase + w.ownDown + (holding ? w.ballLoss : 0);
  const sign = attacker.teamId === board.us ? 1 : -1;
  return (at) => {
    if (!reach || board.occupant[key(at)]) return 0;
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
    return sign * reach * (reward - odds.attackerDown * loss);
  };
}
