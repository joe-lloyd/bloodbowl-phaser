import type { ActTwo, LedgerLine } from "../../../boundary/careerActTwo";
import { quirkEffects, rent, seizure } from "./ledger";
import { entered, everyNth, holders, line, quirkLine, total } from "./quirks";
import { advance } from "./script";

const lastWeek = "5:week:4";

function takings(two: ActTwo): LedgerLine[] {
  const { job, gambler } = quirkEffects;
  const bets = everyNth(two, gambler.every) ? holders(two, "gambler") : [];
  return [
    ...holders(two, "job").map(player => quirkLine(player, "job", { crowns: job })),
    ...bets.map(player => quirkLine(player, "gambler", { crowns: gambler.crowns })),
  ];
}

function bill(two: ActTwo): LedgerLine[] {
  const { lips } = quirkEffects;
  const talkers = everyNth(two, lips.every) ? holders(two, "lips") : [];
  return [line("Rent to Tallow", { crowns: -rent }), ...talkers.map(player => quirkLine(player, "lips", { crowns: -lips.rent }))];
}

export function rentDue(two: ActTwo) {
  return -total(bill(two), "crowns");
}

export function weekEnds(two: ActTwo) {
  const { taken, ...rest } = two;
  const settled = two.at === lastWeek || taken === undefined ? rest : { ...rest, taken };
  return advance({ ...entered(settled, takings(two)), days: [] });
}

export function rentDay(two: ActTwo) {
  const earned = entered(two, takings(two));
  const due = bill(two);
  const owed = -total(due, "crowns");
  const paid = earned.crowns >= owed;
  const settled = paid
    ? { ...entered(earned, due), rentPaid: two.rentPaid + owed }
    : { ...entered(earned, [line("Rent unpaid · Tallow took the re-roll", { supporters: seizure.supporters })]), seized: true as const };
  return { paid, next: advance({ ...settled, days: [] }) };
}
