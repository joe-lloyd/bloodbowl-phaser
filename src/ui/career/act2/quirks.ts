import type { ActTwo, ClubPlayer, LedgerLine } from "../../../boundary/careerActTwo";
import { cardOf, quirks, type Quirk } from "./deck";
import { quirkEffects } from "./ledger";

type Holder = Pick<ClubPlayer, "name" | "recruit" | "revealed">;

const unexplained = "Nobody’s sure why";
const lineCap = 16;

export function has(player: Pick<ClubPlayer, "recruit">, quirk: Quirk) {
  const card = cardOf(player.recruit ?? "");
  return card?.shown === quirk || card?.hidden === quirk;
}

export function holders(two: Pick<ActTwo, "club">, quirk: Quirk) {
  return two.club.filter(player => has(player, quirk));
}

export function spooked(two: Pick<ActTwo, "fixtures">, player: Pick<ClubPlayer, "recruit">) {
  return has(player, "omens") && everyNth(two, quirkEffects.omens.every);
}

export function onDays({ out, nights }: Pick<ClubPlayer, "out" | "nights">) {
  return out === 0 && !nights;
}

export function available(two: Pick<ActTwo, "club" | "fixtures">) {
  return two.club.filter(player => onDays(player) && !spooked(two, player));
}

export function known(player: Holder, quirk: Quirk) {
  return cardOf(player.recruit ?? "")?.shown === quirk || player.revealed === true;
}

export function line(text: string, { crowns = 0, supporters = 0 }: { crowns?: number; supporters?: number }): LedgerLine {
  return { text, crowns, supporters };
}

export function quirkLine(player: Holder, quirk: Quirk, change: { crowns?: number; supporters?: number }) {
  return line(known(player, quirk) ? player.name + " · " + quirks[quirk].name : unexplained, change);
}

export function total(lines: readonly LedgerLine[], key: "crowns" | "supporters") {
  return lines.reduce((sum, entry) => sum + entry[key], 0);
}

export function entered(two: ActTwo, lines: readonly LedgerLine[]): ActTwo {
  const kept = lines.filter(entry => entry.crowns !== 0 || entry.supporters !== 0);
  return {
    ...two,
    crowns: Math.max(0, two.crowns + total(kept, "crowns")),
    supporters: Math.max(0, two.supporters + total(kept, "supporters")),
    lines: [...(two.lines ?? []), ...kept].slice(-lineCap),
  };
}

export function weekNumber(two: Pick<ActTwo, "fixtures">) {
  return (two.fixtures?.length ?? 0) + 1;
}

export function everyNth(two: Pick<ActTwo, "fixtures">, every: number) {
  return weekNumber(two) % every === 0;
}
