import type { LuckTally } from "../catalogue-study/luck";

export function luckLead(tallies: readonly LuckTally[], side: 0 | 1): number {
  let lead = 0;
  for (const { side: roller, roll, successes, chance } of tallies) {
    if (roll !== "Worth") continue;
    lead += roller === side ? successes - chance : chance - successes;
  }
  return lead;
}
