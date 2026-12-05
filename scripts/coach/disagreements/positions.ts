import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { GAME_TYPES } from "../../../src/game/variants/gameTypes";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { plannerWeights } from "../../../src/simulation/ai/planner";
import { shortlist } from "../../../src/simulation/ai/search";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { runSeeds, SEED_OPTIONS, seedCommand } from "../seed-runner";
import { PLANNER, type Root, sampleBoards } from "./boards";
import { type Position } from "./schema";

const { values } = parseArgs({
  options: {
    ...SEED_OPTIONS,
    "per-game": { type: "string", default: "2" },
    out: { type: "string", default: "sim-results/disagreements/positions.jsonl" },
  },
});

async function taught(root: Root): Promise<boolean> {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  const point = await enumerateDecision(game, null);
  return shortlist({ game, point }, plannerWeights({ game, point }, PLANNER), 2).length >= 2;
}

async function positionsOf(seed: number, perGame: number): Promise<Position[]> {
  const gameType = GAME_TYPES[seed % GAME_TYPES.length] ?? "sevens";
  const pairing = Math.floor(seed / GAME_TYPES.length);
  const { boards } = await sampleBoards({ gameType, seed, pairing, perGame });
  const out: Position[] = [];
  for (const [board, root] of boards.entries())
    if (await taught(root)) out.push({ seed, lesson: out.length, board, us: root.us, save: JSON.stringify(root.save) });
  return out;
}

const perGame = Number(values["per-game"]);
const { common } = seedCommand(values, import.meta.url);
await runSeeds({
  ...common,
  label: "replayed",
  settings: { perGame },
  play: (seed) => positionsOf(seed, perGame),
  merge: (files) => files.map((file) => readFileSync(file, "utf8")).join("\n"),
});
