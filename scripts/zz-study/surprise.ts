import { BUDGETS, createSearchCoach, withoutDeadline } from "../../src/simulation/ai/search";
import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import {
  GAME_TYPES,
  type GameType,
  readGameType,
} from "../../src/game/variants/gameTypes";
import type { Coach } from "../../src/simulation/coach";
import {
  type HardShape,
  candidateFor,
  readHardShape,
} from "../coach/policy-study/candidate";
import { runSeeds } from "../coach/seed-runner";
import { createUnitPlayer } from "../coach/training-loop/unit";
import { createStopwatch } from "../coach/quick-test/stopwatch";
import { gainOf, scoredUnit, verdictOn } from "../coach/quick-test/verdict";
import { weightsIn } from "../coach/quick-test/weightFile";

const COACHES = {
  planner: { games: 12_800, shape: null },
  hard: { games: 1248, shape: { samples: 4 } },
} as const;
const LEGS = 4;
const LAST_SEED = 2_000_000_000;

const { values } = parseArgs({
  options: {
    weights: { type: "string" },
    against: { type: "string" },
    shape: { type: "string" },
    pair: { type: "string" },
    "against-shape": { type: "string" },
    coach: { type: "string", default: "planner" },
    "game-type": { type: "string" },
    games: { type: "string" },
    seed: { type: "string" },
    workers: { type: "string", default: "8" },
    "play-all": { type: "boolean", default: false },
    worker: { type: "boolean", default: false },
    out: { type: "string", default: "sim-results/quick-test/result.json" },
  },
});

const coach = z.enum(["planner", "hard"]).parse(values.coach);

function shapeFrom(text: string | undefined): HardShape | null {
  if (text === undefined) return COACHES[coach].shape;
  if (coach !== "hard")
    throw new Error("--shape and --against-shape need --coach hard");
  return readHardShape(text);
}

function shapesAsked() {
  if (values.weights === undefined && values.shape === undefined)
    throw new Error("--weights or --shape must say what to test");
  return {
    changed: shapeFrom(values.shape),
    against: shapeFrom(values["against-shape"]),
  };
}
const shapes = shapesAsked();
const fileText = (file: string | undefined) =>
  file === undefined ? "{}" : readFileSync(file, "utf8");
const changed = fileText(values.weights);
const against = fileText(values.against);
const gameTypes = values["game-type"]
  ? [readGameType(values["game-type"])]
  : GAME_TYPES;

const legend = withoutDeadline(BUDGETS.legend), hard = withoutDeadline(BUDGETS.hard);
const SHAPES: Record<string, any> = { legend: { ...legend, surprises: false }, surprise: { ...legend, surprises: true }, hard, hardSurprise: { ...hard, surprises: true } };
const [plusName, minusName] = (values.pair ?? "surprise,legend").split(",") as [string, string];
const budgets = { changed: SHAPES[plusName], against: SHAPES[minusName] };
const stopwatch = createStopwatch();

function playerFor(gameType: GameType) {
  const coachWith = (text: string, side: keyof typeof shapes) => {
    const weights = weightsIn(parseJson(text, z.unknown()), gameType);
    return (): Coach =>
      stopwatch.timed(side, createSearchCoach({ name: side, budget: budgets[side] }));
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

const pairings = Math.ceil(Number(values.games ?? COACHES[coach].games) / LEGS);

await runSeeds({
  entry: fileURLToPath(import.meta.url),
  args: process.argv.slice(2),
  label: "four-game",
  out: values.out,
  first: values.seed ? Number(values.seed) : randomInt(LAST_SEED),
  games: pairings,
  workers: Number(values.workers),
  worker: values.worker,
  settings: {
    coach,
    pair: values.pair ?? "",
    changed,
    against,
    shapes: JSON.stringify(shapes),
    gameTypes: gameTypes.join(","),
  },
  play: playUnit,
  ...(!values["play-all"] && {
    gainOf: (file: string) => gainOf(parseJson(readFileSync(file, "utf8"), scoredUnit)),
  }),
  merge: (files) =>
    `[${files.map((file) => readFileSync(file, "utf8")).join(",\n")}]\n`,
});
if (!values.worker) {
  const units = parseJson(fileText(values.out), z.array(scoredUnit));
  console.log(verdictOn(units, pairings).join("\n"));
}
