import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { RosterName as R } from "../../../types/Team";
import { recruit } from "../squad";

export const formerName = "Rook";
export const thalen = { cast: "rook", name: "Thalen", number: 8, roster: R.DARK_ELF } as const;

function elfPosition({ position, promoted }: ClubPlayer) {
  if (!promoted) return recruit(thalen.roster).positionName;
  return position.includes("Blitzer") ? "Dark Elf Blitzer" : "Dark Elf Runner";
}

function outdated({ cast, name, roster }: ClubPlayer) {
  return cast === thalen.cast && (name !== thalen.name || roster !== thalen.roster);
}

export function introduced(two: ActTwo): ActTwo {
  if (two.club.every(player => !outdated(player))) return two;
  return { ...two, club: two.club.map(player => outdated(player)
    ? { ...player, name: thalen.name, roster: thalen.roster, position: elfPosition(player) }
    : player) };
}
