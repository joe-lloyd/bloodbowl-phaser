import { parseArgs } from "node:util";
import { GAME_TYPES, readGameType } from "../../../src/game/variants/gameTypes";
import { sampleSeed } from "../../../src/simulation/ai/search";
import { runSeeds, SEED_OPTIONS, seedCommand } from "../seed-runner";
import { sampleBoards } from "./boards";
import { type MinedMatch, readMinedMatch } from "./schema";
import { teach } from "./teacher";

const { values } = parseArgs({
  options: {
    ...SEED_OPTIONS,
    "game-type": { type: "string", default: "all" },
    samples: { type: "string", default: "64" },
    options: { type: "string", default: "10" },
    "per-game": { type: "string", default: "2" },
    out: { type: "string", default: "sim-results/disagreements/boards.json" },
  },
});

const types = values["game-type"] === "all" ? GAME_TYPES : [readGameType(values["game-type"])];
const settings = {
  gameTypes: types.join(","),
  samples: Number(values.samples),
  options: Number(values.options),
  perGame: Number(values["per-game"]),
};
const { common } = seedCommand({ ...values, "game-type": types[0] }, import.meta.url);

async function mine(seed: number): Promise<MinedMatch> {
  const gameType = types[seed % types.length] ?? "sevens";
  const pairing = Math.floor(seed / types.length);
  const sampled = await sampleBoards({ gameType, seed, pairing, perGame: settings.perGame });
  const lessons = [];
  for (const [k, root] of sampled.boards.entries()) {
    const lesson = await teach(root, { samples: settings.samples, options: settings.options, seed: sampleSeed(seed, k) });
    if (lesson) lessons.push(lesson);
  }
  return { seed, gameType, declarations: sampled.declarations, skipped: sampled.boards.length - lessons.length, lessons };
}

await runSeeds({
  ...common,
  label: "mined",
  settings,
  play: mine,
  merge: (files) => JSON.stringify({ format: "coach-disagreements-1", matches: files.map((file) => readMinedMatch(file)) }),
});
