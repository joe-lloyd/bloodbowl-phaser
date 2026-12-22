import type { ActTwo, LedgerLine } from "../../../boundary/careerActTwo";
import { quirkEffects, rent, seizure } from "./ledger";
import { entered, everyNth, holders, line, quirkLine, total } from "./quirks";
import { payroll, payWages, wageBill } from "./rota";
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

export function earned(two: ActTwo) {
  return entered(two, takings(two));
}

export function wagesShort(two: ActTwo) {
  return two.act === 6 && earned(two).crowns < wageBill(two);
}

export function closeWeek(two: ActTwo) {
  const { taken, ...rest } = two;
  const settled = two.at === lastWeek || taken === undefined ? rest : { ...rest, taken };
  return advance({ ...settled, days: [] });
}

export function weekEnds(two: ActTwo) {
  const paid = two.act === 6 ? payWages(earned(two), payroll(two).map(({ id }) => id)) : earned(two);
  return closeWeek(paid);
}

export function rentDay(two: ActTwo) {
  const inHand = earned(two);
  const due = bill(two);
  const owed = -total(due, "crowns");
  const paid = inHand.crowns >= owed;
  const settled = paid
    ? { ...entered(inHand, due), rentPaid: two.rentPaid + owed }
    : { ...entered(inHand, [line("Rent unpaid · Tallow took the re-roll", { supporters: seizure.supporters })]), seized: true as const };
  return { paid, next: advance({ ...settled, days: [] }) };
}
