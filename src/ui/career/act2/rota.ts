import type { ActTwo, ClubPlayer } from "../../../boundary/careerActTwo";
import { returnWeeks, wage } from "./ledger";
import { entered, line } from "./quirks";

export function nightShift({ club }: Pick<ActTwo, "club">) {
  return club.filter(player => player.nights);
}

export function swappable(two: Pick<ActTwo, "act" | "club">) {
  return two.act === 6 ? [] : nightShift(two);
}

export function payroll({ club }: Pick<ActTwo, "club">) {
  return club.filter(player => player.cast !== "ash");
}

function onShift({ nights: _shift, back: _back, ...player }: ClubPlayer, nights: boolean): ClubPlayer {
  return nights ? { ...player, nights } : player;
}

export function rostered(two: ActTwo, works: (player: ClubPlayer) => boolean): ActTwo {
  return { ...two, club: two.club.map(player => onShift(player, works(player))) };
}

export function backToDays(two: ActTwo, id: string) {
  return { ...two, club: two.club.map(player => player.id === id ? onShift(player, false) : player) };
}

export function wageOf({ act }: Pick<ActTwo, "act">) {
  return act === 6 ? wage.season : wage.crown;
}

export function wageBill(two: ActTwo) {
  return payroll(two).length * wageOf(two);
}

export function payWages(two: ActTwo, ids: readonly string[]): ActTwo {
  const paid = payroll(two).filter(player => ids.includes(player.id));
  const bill = paid.length * wageOf(two);
  if (bill > two.crowns) return two;
  const unpaid = new Set(payroll(two).filter(player => !paid.includes(player)));
  return entered(rostered(two, player => unpaid.has(player)), [line("Wages · " + String(paid.length) + (paid.length === 1 ? " player" : " players"), { crowns: -bill })]);
}

export function firstBack(two: ActTwo) {
  return Math.ceil(nightShift(two).length / returnWeeks);
}

export function comeBack(two: ActTwo, ids: readonly string[]): ActTwo {
  const first = new Set(nightShift(two).filter(player => ids.includes(player.id)).slice(0, firstBack(two)));
  const rest = nightShift(two).filter(player => !first.has(player));
  const half = Math.ceil(rest.length / 2);
  const dates = new Map(rest.map((player, i) => [player.id, i < half ? 2 : returnWeeks]));
  return { ...two, club: rostered(two, player => !first.has(player) && player.nights === true).club.map(player => {
    const back = dates.get(player.id);
    return back === undefined ? player : { ...player, back };
  }) };
}

export function shiftEnds(two: ActTwo, week: number): ActTwo {
  return { ...two, club: two.club.map(player => player.back !== undefined && player.back <= week ? onShift(player, false) : player) };
}
