import { parseArgs } from "node:util";
import { runSeeds, SEED_OPTIONS, seedCommand } from "../seed-runner";
import { probeMatch } from "./match";
import { readProbedMatch } from "./observations";

const { values } = parseArgs({
  options: {
    ...SEED_OPTIONS,
    samples: { type: "string", default: "8" },
    hard: { type: "boolean", default: false },
    out: { type: "string", default: "sim-results/pass-probe/sevens.json" },
  },
});

const { gameType, common } = seedCommand(values, import.meta.url);
const probe = { samples: Number(values.samples), hard: values.hard };

await runSeeds({
  ...common,
  settings: { gameType, ...probe },
  play: (seed) => probeMatch(gameType, seed, { ...probe, seed }),
  merge: (files) =>
    JSON.stringify({ format: "pass-probe-1", gameType, matches: files.map((file) => readProbedMatch(file)) }),
});
