import { parseArgs } from "node:util";
import { runSeeds, SEED_OPTIONS, seedCommand } from "../seed-runner";
import { coverageOf, readPlayedMatch } from "./model";
import { playCoverageMatch } from "./play";

const { values } = parseArgs({
  options: { ...SEED_OPTIONS, out: { type: "string", default: "sim-results/coverage/sevens.json" } },
});

const { gameType, common } = seedCommand(values, import.meta.url);

await runSeeds({
  ...common,
  settings: { gameType },
  play: (seed) => playCoverageMatch(gameType, seed),
  merge: (files) => JSON.stringify(coverageOf(files.map((file) => readPlayedMatch(file)))),
});
