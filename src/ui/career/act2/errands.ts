import type { Career } from "../../../boundary/career";
import { vouchers, type ActTwo, type ClubPlayer, type Errand, type LedgerLine, type Voucher } from "../../../boundary/careerActTwo";
import type { Card } from "./deck";
import { quirkEffects, trainSpp, treatFee, weekDays, workPay } from "./ledger";
import { built, invoice, works, type Job } from "./ground";
import { entered, everyNth, has, holders, line, onDays, weekNumber } from "./quirks";
import { canSign, reveal, sign } from "./signing";
import { comingFixture, nextStep } from "./script";
import { backToDays, nightShift } from "./rota";

export function inWeek(two: ActTwo) {
  return nextStep(two)?.kind === "week";
}

export function dayLimit(two: ActTwo) {
  const { homesick } = quirkEffects;
  const away = everyNth(two, homesick.every) && holders(two, "homesick").length > 0;
  return Math.max(0, weekDays - Number(away) - Number(travelDay(two)) - owedDays(two));
}

export function owedDays(two: ActTwo) {
  return two.at === "3:week:6" ? two.ground?.owed ?? 0 : 0;
}

export function travelDay(two: ActTwo) {
  if (two.act !== 3) return false;
  return (two.flags.ferry === "fish" && weekNumber(two) === 3) || (two.flags.ferry === "walk" && weekNumber(two) === 4);
}

export function daysLeft(two: ActTwo) {
  return inWeek(two) ? Math.max(0, dayLimit(two) - (two.days ?? []).length) : 0;
}

export function boardOpen(two: ActTwo) {
  return inWeek(two) && (two.days ?? []).includes("Board");
}

export function trainees(two: ActTwo) {
  return two.club.filter(player => onDays(player) && !has(player, "job"));
}

export function injured(two: ActTwo) {
  return two.club.filter(player => player.out > 0);
}

export function visitors(two: ActTwo) {
  return vouchers.filter(by => two.club.some(player => player.cast === by));
}

export function affordable(two: ActTwo) {
  return works(two).filter(work => work.crowns <= two.crowns);
}

const refusals: Record<Errand, (two: ActTwo) => string> = {
  Train: two => trainees(two).length > 0 ? "" : "Nobody fit to train.",
  Treat: two => {
    if (injured(two).length === 0) return "Everyone is fit.";
    return two.crowns < treatFee ? "Not enough crowns." : "";
  },
  Work: () => "",
  Board: two => boardOpen(two) ? "The board is open." : "",
  Visit: two => {
    if (nightShift(two).length > 0) return "";
    if (visitors(two).length === 0) return "Nobody to visit.";
    return two.deck.board.length > 0 ? "" : "Nothing on the board.";
  },
  Scout: two => {
    if (!comingFixture(two)) return "Three of them. You’ve played them all.";
    return (two.days ?? []).includes("Scout") ? "Already scouted." : "";
  },
  Build: two => affordable(two).length > 0 ? "" : "Nothing to build.",
};

export function closed(two: ActTwo, errand: Errand) {
  return daysLeft(two) > 0 ? refusals[errand](two) : "No days left.";
}

function spend(two: ActTwo, errand: Errand, lines: LedgerLine[] = []): ActTwo {
  const days = two.days ?? [];
  const fresh = days.length === 0 ? { ...two, lines: [] } : two;
  return { ...entered(fresh, lines), days: [...days, errand] };
}

function improve(two: ActTwo, gain: (player: ClubPlayer) => Partial<ClubPlayer>): ActTwo {
  return { ...two, club: two.club.map(player => ({ ...player, ...gain(player) })) };
}

export function train(two: ActTwo, id: string): ActTwo {
  const fit = new Set(trainees(two).map(player => player.id));
  if (closed(two, "Train") || !fit.has(id)) return two;
  const studied = (player: ClubPlayer) => fit.has(player.id) && has(player, "study") ? quirkEffects.study : 0;
  return spend(improve(two, player => ({ spp: player.spp + (player.id === id ? trainSpp : 0) + studied(player) })), "Train");
}

export function treat(two: ActTwo, id: string): ActTwo {
  const patient = injured(two).find(player => player.id === id);
  if (closed(two, "Treat") || !patient) return two;
  const [second] = two.ground?.treatment ? injured(two).filter(player => player !== patient).sort((a, b) => b.out - a.out) : [];
  const healed = improve(two, player => ({ out: player === patient || player === second ? player.out - 1 : player.out }));
  return spend(healed, "Treat", [line("Treated " + patient.name, { crowns: -treatFee })]);
}

export function build(two: ActTwo, job: Job): ActTwo {
  const chosen = affordable(two).find(({ id }) => id === job);
  if (closed(two, "Build") || !chosen || !two.ground) return two;
  const next = { ...two, ground: built(two.ground, job) };
  return chosen.days === 0 ? entered(next, [invoice(chosen)]) : spend(next, "Build", [invoice(chosen)]);
}

export function work(two: ActTwo): ActTwo {
  return closed(two, "Work") ? two : spend(two, "Work", [line("Work", { crowns: workPay })]);
}

export function scout(two: ActTwo): ActTwo {
  return closed(two, "Scout") ? two : spend(two, "Scout");
}

export function openBoard(two: ActTwo): ActTwo {
  return closed(two, "Board") ? two : spend(two, "Board");
}

export function canTryOut(two: ActTwo) {
  return boardOpen(two) && daysLeft(two) > 0;
}

export function triedOut(two: ActTwo, card: string): ActTwo {
  return canTryOut(two) ? spend(reveal(two, card), "Board") : two;
}

export function visit(two: ActTwo, by: Voucher, card: string): ActTwo {
  if (closed(two, "Visit") || !visitors(two).includes(by) || !two.deck.board.includes(card)) return two;
  const told = reveal(two, card);
  return spend({ ...told, deck: { ...told.deck, vouch: { card, by } } }, "Visit");
}

export function swapShift(two: ActTwo, id: string): ActTwo {
  if (closed(two, "Visit") || nightShift(two).every(player => player.id !== id)) return two;
  const { freeSwap, ...rest } = backToDays(two, id);
  return freeSwap ? rest : spend(rest, "Visit");
}

export function grudgeAgainst(two: ActTwo, card: Card) {
  if (!has({ recruit: card.id }, "grudge") || two.deck.vouch?.card === card.id) return;
  return two.club.find(player => player.cast !== undefined && player.cast === card.grudge);
}

export function signable(two: ActTwo, card: Card) {
  return boardOpen(two) && !grudgeAgainst(two, card) && canSign(two, card);
}

export function signAtBoard(two: ActTwo, card: Card, origin: Career["origin"]) {
  return signable(two, card) ? sign(two, card.id, origin) : two;
}
