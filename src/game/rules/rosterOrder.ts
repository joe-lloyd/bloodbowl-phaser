import type { Player } from "../../types/Player";
import type { Team } from "../../types/Team";
import { rosterSlotsFor } from "./playerSlots";

type Roster = Pick<Team, "club" | "players">;

export function rosterSlotNumbers(team: Roster): number[] {
  const count = rosterSlotsFor(team);
  const extra = team.players
    .map((player) => player.number)
    .filter((number) => number > count)
    .sort((a, b) => a - b);
  return [
    ...Array.from({ length: count }, (_, index) => index + 1),
    ...new Set(extra),
  ];
}

function newNumbers(team: Roster, from: number, to: number): Map<string, number> {
  const numbers = rosterSlotNumbers(team);
  const order = numbers.map((number) =>
    team.players.find((player) => player.number === number)
  );
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  const renumbered = new Map<string, number>();
  for (const [index, player] of order.entries()) {
    const number = numbers[index];
    if (player && number !== undefined) renumbered.set(player.id, number);
  }
  return renumbered;
}

export function slidePlayer(
  team: Roster,
  fromSlot: number,
  toSlot: number
): Player[] {
  const numbers = rosterSlotNumbers(team);
  const from = numbers.indexOf(fromSlot);
  const to = numbers.indexOf(toSlot);
  if (from === -1 || to === -1 || from === to) return team.players;
  const renumbered = newNumbers(team, from, to);
  return team.players.map((player) => {
    const number = renumbered.get(player.id);
    return number === undefined || number === player.number
      ? player
      : { ...player, number };
  });
}
