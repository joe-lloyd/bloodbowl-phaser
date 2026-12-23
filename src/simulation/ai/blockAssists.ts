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

interface Side {
  board: Board;
  subject: FieldPlayer;
  opponent: Placed;
  activeTeamId: string;
}

const asks = (
  { board, opponent: { player }, activeTeamId }: Side,
  mate: FieldPlayer
): boolean =>
  lendsAssistBeside({
    assister: mate,
    opponent: player,
    involved: [player.id],
    allPlayers: board.everyone,
    action: "block",
    activeTeamId,
  });

function lentOn(board: Board): Map<number, boolean> {
  const known = lent.get(board);
  if (known) return known;
  const given = new Map<number, boolean>();
  lent.set(board, given);
  return given;
}

function lends(side: Side, mate: FieldPlayer): boolean {
  const { board, opponent, activeTeamId } = side;
  const home = key(opponent.player.gridPosition);
  if (board.occupant[home] !== opponent.player) return asks(side, mate);
  const given = lentOn(board);
  const pair = key(mate.gridPosition) * board.occupant.length + home;
  const slot = pair * 2 + Number(mate.teamId === activeTeamId);
  let gives = given.get(slot);
  if (gives === undefined) given.set(slot, (gives = asks(side, mate)));
  return gives;
}

function assists(side: Side): number {
  const { board, subject, opponent } = side;
  let count = 0;
  for (const mate of board.everyone) {
    if (mate.teamId !== subject.teamId || mate.id === subject.id) continue;
    if (distance(mate.gridPosition, opponent.at) !== 1) continue;
    if (lends(side, mate)) count++;
  }
  return count;
}

export function blockStrengths(
  board: Board,
  { attacker, defender, activeTeamId }: Contact
): Pick<BlockAnalysis, "attackerST" | "defenderST"> {
  const cover = barricadeBetween(attacker.at, defender.at) ? 1 : 0;
  const attacking = { board, subject: attacker.player, opponent: defender, activeTeamId };
  const defending = { board, subject: defender.player, opponent: attacker, activeTeamId };
  return {
    attackerST: attacker.player.stats.ST + assists(attacking),
    defenderST: defender.player.stats.ST + cover + assists(defending),
  };
}
