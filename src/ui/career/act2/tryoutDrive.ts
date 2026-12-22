import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { practice } from "./practice";
import { candidate } from "./signing";

const tryoutTurns = 2;

export function prepareTryout(run: Career, two: ActTwo, id: string) {
  const trialist = candidate(two, id, run.origin);
  if (!trialist) return;
  return { drive: practice(run, two, { lead: trialist, turns: tryoutTurns }), task: "Tryout · " + trialist.name + " has the ball. Two turns to score." };
}
