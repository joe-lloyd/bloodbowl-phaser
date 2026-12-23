import { type Career, origins } from "../../src/boundary/career";
import { createCoachRng } from "../../src/simulation/rng";
import { freshCareer } from "../../src/ui/career/archetypes";
import { entry } from "../../src/ui/career/squad";
import { playActOne } from "./actOne";
import { plugInDevice } from "./device";
import type { Outcome } from "./report";
import { playStory } from "./story";
import { Walk } from "./walk";

function hero(seed: number): Career {
  const gender = Math.floor(seed / origins.length) % 2 === 0 ? "Female" : "Male";
  return { ...freshCareer({ origin: entry(origins, seed % origins.length), gender, name: "Renn", club: "Low Ward Rags" }), week: { days: [] } };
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
