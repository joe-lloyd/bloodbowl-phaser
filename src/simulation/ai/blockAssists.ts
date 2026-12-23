import { barricadeBetween } from "../../game/rules/pitchSquares";
import { lendsAssistBeside } from "../../game/validators/AssistValidator";
import type { BlockAnalysis } from "../../types/Actions";
import { type Board, type FieldPlayer, type Square, distance, key } from "./board";

const lent = new WeakMap<Board, Map<number, boolean>>();

interface Placed {
  player: FieldPlayer;
  at: Square;
}

interface Contact {
  attacker: Placed;
  defender: Placed;
  activeTeamId: string;
}

function asks(board: Board, mate: FieldPlayer, { player }: Placed, activeTeamId: string): boolean {
  return lendsAssistBeside({
    assister: mate,
    opponent: player,
    involved: [player.id],
    allPlayers: board.everyone,
    action: "block",
    activeTeamId,
  });
}

function lends(board: Board, mate: FieldPlayer, opponent: Placed, activeTeamId: string): boolean {
  const home = key(opponent.player.gridPosition);
  if (board.occupant[home] !== opponent.player)
    return asks(board, mate, opponent, activeTeamId);
  let given = lent.get(board);
  if (!given) lent.set(board, (given = new Map()));
  const pair = key(mate.gridPosition) * board.occupant.length + home;
  const slot = pair * 2 + Number(mate.teamId === activeTeamId);
  let gives = given.get(slot);
  if (gives === undefined)
    given.set(slot, (gives = asks(board, mate, opponent, activeTeamId)));
  return gives;
}

function assists(board: Board, subject: FieldPlayer, opponent: Placed, activeTeamId: string): number {
  let count = 0;
  for (const mate of board.everyone) {
    if (mate.teamId !== subject.teamId || mate.id === subject.id) continue;
    if (distance(mate.gridPosition, opponent.at) !== 1) continue;
    if (lends(board, mate, opponent, activeTeamId)) count++;
  }
  return count;
}

export function blockStrengths(
  board: Board,
  { attacker, defender, activeTeamId }: Contact
): Pick<BlockAnalysis, "attackerST" | "defenderST"> {
  const cover = barricadeBetween(attacker.at, defender.at) ? 1 : 0;
  return {
    attackerST:
      attacker.player.stats.ST +
      assists(board, attacker.player, defender, activeTeamId),
    defenderST:
      defender.player.stats.ST +
      cover +
      assists(board, defender.player, attacker, activeTeamId),
  };
}
