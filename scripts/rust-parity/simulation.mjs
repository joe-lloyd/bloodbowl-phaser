import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { simulate } from "../../src/boundary/nativeSimulator.ts";
import { quietEngine } from "../../src/boundary/simulationLog.ts";
import { makeCoach, simulationCoach } from "../../src/simulation/commands/shared.ts";
import { createSimGame, runMatch } from "../../src/simulation/runMatch.ts";
import { createPlannerCoach } from "../../src/simulation/ai/planner.ts";
import { parseWeightFile } from "../../src/simulation/ai/weights.ts";
import { coverageMatches } from "../coach/action-coverage/play.ts";
import { candidateFor } from "../coach/policy-study/candidate.ts";
import { createStopwatch } from "../coach/quick-test/stopwatch.ts";
import { weightsIn } from "../coach/quick-test/weightFile.ts";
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
    gameType,
    plus: weighted("plus", 47), minus: weighted("minus", 43),
  });
  return play(17);
}

async function hardExperiment() {
  const watch = createStopwatch();
  const weights = weightsIn({}, "sevens");
  const side = (name, shape) => () => watch.timed(name, candidateFor("hard", weights, shape), {
    level: "hard",
    weights: { ...weights.weights, rosters: weights.rosters, gameTypes: weights.gameTypes },
    shape,
  });
  const play = createUnitPlayer({
    gameType: "sevens",
    plus: side("changed", { samples: 1, options: 2 }),
    minus: side("against", { samples: 2, options: 3 }),
  });
  const unit = await play(17);
  const { changed, against } = watch.read();
  assert.ok(changed > 0 && against > 0);
  return unit;
}

async function checkObserver() {
  const seed = 43;
  const rosters = ["Human", "Orc"];
  const settings = { seed, rosters, coaches: [coach("random"), coach("planner")], kickingTeamId: "team2", maxCommands: 85 };
  const game = createSimGame(seed, rosters, 3, "sevens-lineup");
  const observed = await runMatch({ ...settings, game });
  const native = await runMatch(settings);
  assert.deepEqual(native, observed);
  assert.equal(observed.findings.at(-1)?.kind, "budget-exhausted");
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

const warm = await timed("rust", () => fixture("planner", "sevens", 7001));
const [first, , last] = await Promise.all([
  fixture("planner", "sevens", 7001),
  assert.rejects(simulate({}), /Rust simulation failed/),
  fixture("random", "sevens", 7002),
]);
assert.deepEqual(first, warm.result);
assert.deepEqual(last, await fixture("random", "sevens", 7002));
await checkObserver();
for (const type of ["sevens", "gutter-bowl", "street-bowl", "beach-bowl"]) {
  await compare(type, () => fixture("planner", type, 7000));
}
for (const name of ["random", "heuristic"]) await compare(name, () => fixture(name, "sevens", 7000));
const developed = coverageMatches("gutter-bowl", { coach: { level: "planner" }, teams: "developed", held: "pitch" });
await compare("developed team action and skill counts", () => developed(7));
for (const coach of [{ level: "planner" }, { level: "hard", samples: 1 }]) {
  const play = coverageMatches("deathbowl", { coach, teams: "starting", held: "pitch" });
  await compare("Deathbowl " + coach.level + " action and skill counts per seat", async () => {
    const result = await play(coach.level === "planner" ? 7 : 3);
    assert.ok(result.completed);
    assert.equal(result.teams.length, 4);
    return result;
  });
}
await compare("four mirrored planner games", sample);
for (const type of ["gutter-bowl", "street-bowl", "beach-bowl"]) {
  await compare(type + " mirrored games", () => sample(type));
}
for (const seed of [7000, 7001]) await compare("Hard vs planner " + seed, () => fixture("hard", "sevens", seed));
await compare("Hard quick-test 1x2 vs 2x3", hardExperiment);
