import { type Career, origins, talents } from "../../src/boundary/career";
import { getStandardRosterNames } from "../../src/data/RosterTemplates";
import { createCoachRng } from "../../src/simulation/rng";
import { entry } from "../../src/ui/career/squad";
import { playActOne } from "./actOne";
import { plugInDevice } from "./device";
import type { Outcome } from "./report";
import { playStory } from "./story";
import { Walk } from "./walk";

function hero(seed: number): Career {
  const crews = getStandardRosterNames();
  return {
    name: "Renn", club: "Low Ward Rags", origin: entry(origins, seed % origins.length), gender: seed % 2 === 0 ? "Female" : "Male",
    talent: entry(talents, seed % talents.length), crew: entry(crews, seed % crews.length), results: [], week: { days: [] },
  };
}

function whereabouts({ results, actTwo }: Career) {
  return actTwo?.at ?? "Act I, drive " + String(results.length + 1);
}

export async function walkCareer(seed: number, seasons: number): Promise<Outcome> {
  const rng = createCoachRng(seed);
  const random = () => rng.next();
  Math.random = random;
  plugInDevice();
  const walk = new Walk(hero(seed), seed, random);
  let broke = "";
  try {
    await playActOne(walk);
    await playStory(walk, seasons);
  } catch (error) {
    broke = error instanceof Error ? error.stack ?? error.message : String(error);
  }
  const { run, log, tally } = walk;
  return { seed, hero: [run.gender, run.origin].join(" "), crew: run.crew, stoppedAt: whereabouts(run), broke, log, tally };
}
