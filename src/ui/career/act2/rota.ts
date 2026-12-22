import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { wage } from "./ledger";
import { entered, line } from "./quirks";

export function nightShift({ club }: Pick<ActTwo, "club">) {
  return club.filter(player => player.nights);
}

export function payroll({ club }: Pick<ActTwo, "club">) {
  return club.filter(player => player.cast !== "ash");
}

function onShift({ nights: _shift, ...player }: ClubPlayer, nights: boolean): ClubPlayer {
  return nights ? { ...player, nights } : player;
}

export function rostered(two: ActTwo, works: (player: ClubPlayer) => boolean): ActTwo {
  return { ...two, club: two.club.map(player => onShift(player, works(player))) };
}

export function backToDays(two: ActTwo, id: string) {
  return rostered(two, player => player.nights === true && player.id !== id);
}

export function payWages(two: ActTwo, ids: readonly string[]): ActTwo {
  const paid = payroll(two).filter(player => ids.includes(player.id));
  const bill = paid.length * wage;
  if (bill > two.crowns) return two;
  const unpaid = new Set(payroll(two).filter(player => !paid.includes(player)));
  return entered(rostered(two, player => unpaid.has(player)), [line("Wages · " + String(paid.length) + (paid.length === 1 ? " player" : " players"), { crowns: -bill })]);
}
