import type { LuckTally } from "../catalogue-study/luck";
import fitted from "./luck-weights.json" with { type: "json" };

const WEIGHTS = new Map(Object.entries(fitted.weights));

export function luckLead(tallies: readonly LuckTally[], side: 0 | 1): number {
  let lead = 0;
  for (const { side: roller, roll, successes, chance } of tallies) {
    const worth = (WEIGHTS.get(roll) ?? 0) * (successes - chance);
    lead += roller === side ? worth : -worth;
  }
  return lead;
}
