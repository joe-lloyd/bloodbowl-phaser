import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { standings } from "./league";
import { advance } from "./script";

export function rentFree({ act }: Pick<ActTwo, "act">) {
  return act !== undefined;
}

export function finishedIn(run: Career, two: ActTwo) {
  return standings(run, two).findIndex(row => row.ours) + 1;
}

export function beginActThree(run: Career, two: ActTwo): ActTwo {
  const { eves: _past, seized: _returned, ...club } = advance(two);
  return { ...club, act: 3, annals: { two: { place: finishedIn(run, two), fixtures: two.fixtures ?? [] } }, fixtures: [], days: [], lines: [] };
}
