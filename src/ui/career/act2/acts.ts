import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { standings } from "./league";
import { advance, placed } from "./script";

export function rentFree({ act }: Pick<ActTwo, "act">) {
  return act !== undefined;
}

export function finishedIn(run: Career, two: ActTwo) {
  return standings(run, two).findIndex(row => row.ours) + 1;
}

function newSeason(two: ActTwo): ActTwo {
  const { eves: _past, seized: _returned, freeSwap: _swap, ...club } = advance(two);
  return { ...club, fixtures: [], days: [], lines: [] };
}

export function beginActThree(run: Career, two: ActTwo): ActTwo {
  return { ...newSeason(two), act: 3, annals: { two: { place: finishedIn(run, two), fixtures: two.fixtures ?? [] } } };
}

export function beginActFive(two: ActTwo): ActTwo {
  const { annals = { two: { place: 1, fixtures: [] } }, fixtures = [] } = two;
  return { ...newSeason(two), act: 5, annals: { ...annals, four: { place: two.cup?.place ?? 4, fixtures } } };
}

export function beginSeason(two: ActTwo): ActTwo {
  const { annals = { two: { place: 1, fixtures: [] } }, fixtures = [], seasons = 0 } = two;
  const record = annals.five ? annals : { ...annals, five: { place: 1, fixtures } };
  return placed({ ...newSeason(two), act: 6, at: "6:week:1", annals: record, seasons: seasons + 1 });
}

export function beginActFour(two: ActTwo): ActTwo {
  const { annals = { two: { place: 1, fixtures: [] } }, fixtures = [] } = two;
  return { ...newSeason(two), act: 4, annals: { ...annals, three: { place: 1, fixtures } } };
}
