import type { Career } from "../../../boundary/career";
import { vouchers, type ActTwo, type ClubPlayer, type Errand, type LedgerLine, type Voucher } from "../../../boundary/careerActTwo";
import type { Card } from "./deck";
import { standing } from "./belongings";
import { hosting, quirkEffects, trainSpp, treatFee, weekDays, workPay } from "./ledger";
import { invoice, works, type Job } from "./ground";
import { entered, everyNth, has, holders, known, line, onDays, weekNumber } from "./quirks";
import { canSign, reveal, sign } from "./signing";
import { comingFixture, nextStep } from "./script";
import { backToDays, nightShift } from "./rota";

export function inWeek(two: ActTwo) {
  return nextStep(two)?.kind === "week";
}

interface Lost {
  days: number;
  because: string;
}

function journey(two: ActTwo): Lost[] {
  const { act, flags } = two;
  const week = weekNumber(two);
  if (act === 5) return week === 1 && flags.boat !== "free" ? [{ days: 1, because: "Loading Dot’s fish took one." }] : [];
  if (act !== 3) return [];
  if (flags.ferry === "fish" && week === 3) return [{ days: 1, because: "Dot’s fish took one." }];
  return flags.ferry === "walk" && week === 4 ? [{ days: 1, because: "The road back took one." }] : [];
}

function debts(two: ActTwo): Lost[] {
  const owed = two.at === "3:week:6" ? two.ground?.owed ?? 0 : 0;
  const out = two.at === "5:week:4" ? (two.taken ?? []).length : 0;
  return [
    { days: owed, because: "Lug’s shift is owed " + (owed === 1 ? "one." : "two.") },
    { days: out, because: "Fetching the last of it takes " + String(out) + "." },
  ];
}

function homesick(two: ActTwo): Lost[] {
  const away = everyNth(two, quirkEffects.homesick.every) ? holders(two, "homesick") : [];
  const named = away.find(player => known(player, "homesick"));
  return [{ days: Math.min(1, away.length), because: (named ? named.name : "Somebody") + " has gone home for one." }];
}

export function lostDays(two: ActTwo) {
  return [...journey(two), ...debts(two), ...homesick(two)].filter(({ days }) => days > 0);
}

export function dayLimit(two: ActTwo) {
  return Math.max(0, weekDays - lostDays(two).reduce((sum, { days }) => sum + days, 0));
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
  Train: two => {
    if (two.act === 5 && two.taken?.includes("boots")) return "No boots to train in.";
    return trainees(two).length > 0 ? "" : "Nobody fit to train.";
  },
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
  Host: two => {
    const { tin, home = true } = comingFixture(two) ?? {};
    if (two.act !== 5 || home || tin) return "Nobody to fetch.";
    return (two.days ?? []).includes("Host") ? "They’re coming." : "";
  },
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
  const [second] = standing(two, "treatment") ? injured(two).filter(player => player !== patient).sort((a, b) => b.out - a.out) : [];
  const healed = improve(two, player => ({ out: player === patient || player === second ? player.out - 1 : player.out }));
  return spend(healed, "Treat", [line("Treated " + patient.name, { crowns: -treatFee })]);
}

export function build(two: ActTwo, job: Job): ActTwo {
  const chosen = affordable(two).find(({ id }) => id === job);
  if (closed(two, "Build") || !chosen) return two;
  const next = chosen.done(two);
  return chosen.days === 0 ? entered(next, [invoice(chosen)]) : spend(next, "Build", [invoice(chosen)]);
}

export function work(two: ActTwo): ActTwo {
  return closed(two, "Work") ? two : spend(two, "Work", [line("Work", { crowns: workPay })]);
}

export function scout(two: ActTwo): ActTwo {
  return closed(two, "Scout") ? two : spend(two, "Scout");
}

export function host(two: ActTwo): ActTwo {
  return closed(two, "Host") ? two : spend(two, "Host", [line("Their supporters, fetched", { supporters: hosting.supporters })]);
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
