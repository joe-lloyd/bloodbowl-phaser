import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";
import { type Judge, judgeWith } from "./zz-judge";
import { createSearchCoach } from "./src/simulation/ai/search";
import { parseJson } from "./src/boundary/json";
import {
  GAME_TYPES,
  type GameType,
  readGameType,
} from "./src/game/variants/gameTypes";
import type { Coach } from "./src/simulation/coach";
import {
  type HardShape,
  candidateFor,
  readHardShape,
} from "./scripts/coach/policy-study/candidate";
import { runSeeds } from "./scripts/coach/seed-runner";
import { createUnitPlayer } from "./scripts/coach/training-loop/unit";
import { createStopwatch } from "./scripts/coach/quick-test/stopwatch";
import { scoredUnit, verdictOn } from "./scripts/coach/quick-test/verdict";
import { weightsIn } from "./scripts/coach/quick-test/weightFile";

const COACHES = {
  planner: { games: 12_800, shape: null },
  hard: { games: 1248, shape: { samples: 4 } },
} as const;
const LEGS = 4;
const LAST_SEED = 2_000_000_000;

const { values } = parseArgs({
  options: {
    judge: { type: "string" },
    "against-judge": { type: "string" },
    weights: { type: "string" },
    against: { type: "string" },
    shape: { type: "string" },
    "against-shape": { type: "string" },
    coach: { type: "string", default: "planner" },
    "game-type": { type: "string" },
    games: { type: "string" },
    seed: { type: "string" },
    workers: { type: "string", default: "8" },
    worker: { type: "boolean", default: false },
    out: { type: "string", default: "sim-results/quick-test/result.json" },
  },
});

const coach = z.enum(["planner", "hard"]).parse(values.coach);
if (values.weights === undefined && values.shape === undefined)
  throw new Error("--weights or --shape must say what to test");
if (coach !== "hard" && (values.shape ?? values["against-shape"]) !== undefined)
  throw new Error("--shape and --against-shape need --coach hard");
const shapeFrom = (text: string | undefined): HardShape | null =>
  text === undefined ? COACHES[coach].shape : readHardShape(text);
const shapes = {
  changed: shapeFrom(values.shape),
  against: shapeFrom(values["against-shape"]),
};
const fileText = (file: string | undefined) =>
  file === undefined ? "{}" : readFileSync(file, "utf8");
const changed = fileText(values.weights);
const against = fileText(values.against);
const gameTypes = values["game-type"]
  ? [readGameType(values["game-type"])]
  : GAME_TYPES;

const stopwatch = createStopwatch();
const judges = { changed: values.judge, against: values["against-judge"] };
const cuts = Object.fromEntries(Object.entries(judges).map(([side, file]) => [side, file ? judgeWith(JSON.parse(readFileSync(file, "utf8")) as Judge) : null]));

function playerFor(gameType: GameType) {
  const coachWith = (text: string, side: keyof typeof shapes) => {
    const weights = weightsIn(parseJson(text, z.unknown()), gameType);
    return (): Coach =>
      stopwatch.timed(side, cuts[side] ? createSearchCoach({ name: "judge", budget: { samples: shapes[side]!.samples, options: shapes[side]!.options ?? 4, cutAtHandOver: true }, ...weights, cut: cuts[side]! }) : candidateFor(coach, weights, shapes[side]));
  };
  return createUnitPlayer({
    gameType,
    plus: coachWith(changed, "changed"),
    minus: coachWith(against, "against"),
    scratch: `${values.out}.parts`,
  });
}

const players = new Map<GameType, ReturnType<typeof playerFor>>();

async function playUnit(seed: number) {
  const gameType = gameTypes[seed % gameTypes.length] ?? "sevens";
  const player = players.get(gameType) ?? playerFor(gameType);
  players.set(gameType, player);
  const played = await player(Math.floor(seed / gameTypes.length));
  return { gameType, ...played, thinking: stopwatch.read() };
}

for (const gameType of gameTypes)
  for (const text of [changed, against])
    weightsIn(parseJson(text, z.unknown()), gameType);

await runSeeds({
  entry: fileURLToPath(import.meta.url),
  args: process.argv.slice(2),
  label: "four-game",
  out: values.out,
  first: values.seed ? Number(values.seed) : randomInt(LAST_SEED),
  games: Math.ceil(Number(values.games ?? COACHES[coach].games) / LEGS),
  workers: Number(values.workers),
  worker: values.worker,
  settings: {
    coach,
    changed,
    against,
    shapes: JSON.stringify(shapes),
    judges: JSON.stringify(judges),
    gameTypes: gameTypes.join(","),
  },
  play: playUnit,
  merge: (files) =>
    `[${files.map((file) => readFileSync(file, "utf8")).join(",\n")}]\n`,
});
if (!values.worker) {
  const units = parseJson(fileText(values.out), z.array(scoredUnit));
  console.log(verdictOn(units).join("\n"));
}
