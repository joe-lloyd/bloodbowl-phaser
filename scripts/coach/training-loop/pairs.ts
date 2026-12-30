import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { readGameType } from "../../../src/game/variants/gameTypes";
import { simulationCoach } from "../../../src/simulation/commands/shared";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { parseWeightFile } from "../../../src/simulation/ai/weights";
import type { Coach } from "../../../src/simulation/coach";
import { runSeeds, SEED_OPTIONS, seedCommand } from "../seed-runner";
import { createUnitPlayer } from "./unit";

const { values } = parseArgs({
  options: {
    ...SEED_OPTIONS,
    games: { type: "string", default: "8" },
    out: { type: "string", default: "sim-results/pairs/pairs.jsonl" },
    plus: { type: "string", default: "" },
    minus: { type: "string", default: "" },
  },
});

const gameType = readGameType(values["game-type"]);
const { common } = seedCommand(values, import.meta.url);

function coachOf(name: "plus" | "minus"): Coach {
  const text = Buffer.from(values[name], "base64url").toString("utf8");
  const { weights, rosters, gameTypes } = parseWeightFile(
    parseJson(text, z.unknown())
  );
  const coach = createPlannerCoach({ name, weights, rosters, gameTypes });
  return simulationCoach(coach, { level: "planner", weights: { ...weights, rosters, gameTypes } });
}

await runSeeds({
  ...common,
  settings: { gameType, plus: values.plus, minus: values.minus },
  play: createUnitPlayer({
    gameType,
    plus: () => coachOf("plus"),
    minus: () => coachOf("minus"),
    scratch: `${values.out}.parts`,
  }),
  merge: (files) =>
    `${files.map((file) => readFileSync(file, "utf8").trim()).join("\n")}\n`,
});
