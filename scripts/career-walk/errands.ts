import type { ActTwo } from "../../src/boundary/careerActTwo";
import { bids } from "../../src/ui/career/act2/bids";
import { learn, skillOffer } from "../../src/ui/career/act2/development";
import { affordable, build, closed, daysLeft, host, injured, openBoard, signable, signAtBoard, swapShift, train, trainees, treat, work } from "../../src/ui/career/act2/errands";
import { rentFree } from "../../src/ui/career/act2/acts";
import { closeWeek, earned, rentDay, wagesShort, weekEnds } from "../../src/ui/career/act2/rentDay";
import { payroll, payWages, swappable, wageBill, wageOf } from "../../src/ui/career/act2/rota";
import { boardCards } from "../../src/ui/career/act2/signing";
import type { Walk } from "./walk";

const squad = { small: 9, enough: 10 };
const float = 10;
const dayLimit = 30;

type Errand = (walk: Walk, two: ActTwo) => ActTwo | undefined;

function broke(two: ActTwo) {
  if (two.act === undefined) return bids(two).ours < bids(two).theirs + float;
  return two.act === 6 && two.crowns < wageBill(two) * 2;
}

function sign(walk: Walk, two: ActTwo) {
  let next = openBoard(two);
  for (const { card } of boardCards(next, walk.run.origin)) {
    const room = next.club.length < squad.enough && next.crowns - card.fee > float;
    if (room && signable(next, card)) next = signAtBoard(next, card, walk.run.origin);
  }
  return next;
}

const errands: readonly Errand[] = [
  (walk, two) => broke(two) && walk.random() < 0.7 + walk.tally.retries / 10 ? work(two) : undefined,
  (_, two) => {
    const [first] = swappable(two);
    return first && !closed(two, "Visit") ? swapShift(two, first.id) : undefined;
  },
  (walk, two) => closed(two, "Treat") === "" && walk.random() < 0.6 ? treat(two, walk.pick(injured(two)).id) : undefined,
  (walk, two) => two.club.length < squad.small && two.crowns > float && closed(two, "Board") === "" ? sign(walk, two) : undefined,
  (walk, two) => closed(two, "Build") === "" && walk.random() < 0.7 ? build(two, walk.pick(affordable(two)).id) : undefined,
  (walk, two) => closed(two, "Host") === "" && walk.random() < 0.4 ? host(two) : undefined,
  (walk, two) => closed(two, "Train") === "" && walk.random() < 0.35 ? train(two, walk.pick(trainees(two)).id) : undefined,
];

function spendDay(walk: Walk, two: ActTwo) {
  for (const errand of errands) {
    const next = errand(walk, two);
    if (next) return next;
  }
  return work(two);
}

export function payWhoYouCan(walk: Walk, two: ActTwo) {
  const all = payroll(two).map(({ id }) => id);
  const paid = walk.shuffle(all).slice(0, Math.floor(two.crowns / wageOf(two)));
  walk.log.push("Wages · paid " + String(paid.length) + " of " + String(all.length));
  return payWages(two, paid);
}

function settleWeek(walk: Walk, two: ActTwo) {
  if (wagesShort(two)) return closeWeek(payWhoYouCan(walk, earned(two)));
  return rentFree(two) ? weekEnds(two) : rentDay(two).next;
}

function learnSkills(walk: Walk) {
  for (const player of walk.two.club) {
    const offer = skillOffer(player);
    if (offer) walk.keep(learn(walk.two, player.id, walk.pick(offer.skills)));
  }
}

export function playWeek(walk: Walk) {
  for (let count = 0; daysLeft(walk.two) > 0; count++) {
    if (count > dayLimit) throw new Error("the week never ends");
    walk.keep(spendDay(walk, walk.two));
  }
  learnSkills(walk);
  walk.keep(settleWeek(walk, walk.two));
}
