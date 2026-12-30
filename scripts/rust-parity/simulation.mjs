import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { quietEngine } from "../../src/boundary/simulationLog.ts";
import { makeCoach, simulationCoach } from "../../src/simulation/commands/shared.ts";
import { runMatch } from "../../src/simulation/runMatch.ts";
import { createPlannerCoach } from "../../src/simulation/ai/planner.ts";
import { parseWeightFile } from "../../src/simulation/ai/weights.ts";
import { createUnitPlayer } from "../coach/training-loop/unit.ts";

quietEngine();

function coach(name) {
  return makeCoach(name, []);
}

function fixture(level, gameType, seed) {
  return runMatch({
    seed, rosters: ["Human", "Orc"], gameType,
    coaches: [coach(level), coach(level === "hard" ? "planner" : level)],
  });
}

function weighted(name, pickup) {
  return () => {
    const { weights, rosters, gameTypes } = parseWeightFile({ pickup });
    const planner = createPlannerCoach({ name, weights, rosters, gameTypes });
    return simulationCoach(planner, { level: "planner", weights: { ...weights, rosters, gameTypes } });
  };
}

function sample(gameType = "sevens") {
  const play = createUnitPlayer({
    gameType, scratch: "sim-results/check",
    plus: weighted("plus", 47), minus: weighted("minus", 43),
  });
  return play(17);
}

async function timed(engine, run) {
  process.env.BB_SIM_ENGINE = engine;
  const start = performance.now();
  const result = await run();
  return { result, ms: Math.round(performance.now() - start) };
}

async function compare(label, run) {
  const reference = await timed("typescript", run);
  const native = await timed("rust", run);
  assert.deepEqual(native.result, reference.result, label);
  const { final, steps, points, excluded } = native.result;
  const summary = { label, typescript: reference.ms, native: native.ms, final, commands: steps?.length, points, excluded };
  process.stdout.write(JSON.stringify(summary) + "\n");
}

await timed("rust", () => fixture("planner", "sevens", 7001));
for (const type of ["sevens", "gutter-bowl", "street-bowl", "beach-bowl"]) {
  await compare(type, () => fixture("planner", type, 7000));
}
for (const name of ["random", "heuristic"]) await compare(name, () => fixture(name, "sevens", 7000));
await compare("four mirrored planner games", sample);
for (const type of ["gutter-bowl", "street-bowl", "beach-bowl"]) {
  await compare(type + " mirrored games", () => sample(type));
}
for (const seed of [7000, 7001]) await compare("Hard vs planner " + seed, () => fixture("hard", "sevens", seed));
