import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import {
  GAME_TYPES,
  type GameType,
  readGameType,
} from "../../../src/game/variants/gameTypes";
import { candidateFor } from "../policy-study/candidate";
import { runSeeds } from "../seed-runner";
import { createUnitPlayer } from "../training-loop/unit";
import { scoredUnit, verdictOn } from "./verdict";
import { weightsIn } from "./weightFile";

const COACHES = {
  planner: { games: 12_800, samples: null },
  hard: { games: 1248, samples: 4 },
} as const;
const LEGS = 4;
const LAST_SEED = 2_000_000_000;

const { values } = parseArgs({
  options: {
    weights: { type: "string" },
    against: { type: "string" },
    coach: { type: "string", default: "planner" },
    "game-type": { type: "string" },
    games: { type: "string" },
    seed: { type: "string" },
    workers: { type: "string", default: "8" },
    worker: { type: "boolean", default: false },
    out: { type: "string", default: "sim-results/quick-test/result.json" },
  },
});

const weightsPath = z
  .string({ error: "--weights must name a weight file" })
  .parse(values.weights);
const coach = z.enum(["planner", "hard"]).parse(values.coach);
const { samples } = COACHES[coach];
const fileText = (file: string | undefined) =>
  file === undefined ? "{}" : readFileSync(file, "utf8");
const changed = fileText(weightsPath);
const against = fileText(values.against);
const gameTypes = values["game-type"]
  ? [readGameType(values["game-type"])]
  : GAME_TYPES;

function playerFor(gameType: GameType) {
  const coachWith = (text: string) => {
    const weights = weightsIn(parseJson(text, z.unknown()), gameType);
    return () => candidateFor(coach, weights, samples);
  };
  return createUnitPlayer({
    gameType,
    plus: coachWith(changed),
    minus: coachWith(against),
    scratch: `${values.out}.parts`,
  });
}

const players = new Map<GameType, ReturnType<typeof playerFor>>();

async function playUnit(seed: number) {
  const gameType = gameTypes[seed % gameTypes.length] ?? "sevens";
  const player = players.get(gameType) ?? playerFor(gameType);
  players.set(gameType, player);
  return { gameType, ...(await player(Math.floor(seed / gameTypes.length))) };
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
  settings: { coach, changed, against, gameTypes: gameTypes.join(",") },
  play: playUnit,
  merge: (files) =>
    `[${files.map((file) => readFileSync(file, "utf8")).join(",\n")}]\n`,
});
if (!values.worker) {
  const units = parseJson(fileText(values.out), z.array(scoredUnit));
  console.log(verdictOn(units).join("\n"));
}
