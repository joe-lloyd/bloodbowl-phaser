import { parseArgs } from "node:util";
import { GAME_TYPES, readGameType } from "../../../src/game/variants/gameTypes";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { readBoard } from "../../../src/simulation/ai/board";
import { plannerWeights } from "../../../src/simulation/ai/planner";
import { BUDGETS, createSearchCoach, hardCut, type Option, sampleSeed, shortlist, withoutDeadline } from "../../../src/simulation/ai/search";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { createCoachRng } from "../../../src/simulation/rng";
import { PLANNER, type Root, sampleBoards } from "../disagreements/boards";
import { choiceKey, choiceOf } from "../disagreements/describe";
import { bestRival, gapOf, meanOf, playouts, seedsFrom, spreadOf } from "../disagreements/teacher";
import { runSeeds, SEED_OPTIONS, seedCommand } from "../seed-runner";
import { type Labels, type Pair } from "./model";
import { priceBoard } from "./price";
import { type Logged, readLoggedPart } from "./schema";
import { NO_THETA } from "./weights";

const { values } = parseArgs({
  options: {
    ...SEED_OPTIONS,
    "game-type": { type: "string", default: "all" },
    "per-game": { type: "string", default: "6" },
    "hard-samples": { type: "string", default: "4" },
    options: { type: "string", default: "8" },
    samples: { type: "string", default: "128" },
    out: { type: "string", default: "sim-results/search-fit/boards.jsonl" },
  },
});

const types = values["game-type"] === "all" ? GAME_TYPES : [readGameType(values["game-type"])];
const settings = {
  perGame: Number(values["per-game"]),
  hardSamples: Number(values["hard-samples"]),
  options: Number(values.options),
  samples: Number(values.samples),
  gameTypes: types.join(","),
};
const cut = hardCut(true);

interface Keyed {
  options: Option[];
  keys: string[];
}

function keyed(found: readonly Option[], board: ReturnType<typeof readBoard>): Keyed {
  const out: Keyed = { options: [], keys: [] };
  for (const option of found) {
    const key = choiceKey(choiceOf(board, option.activation));
    if (out.keys.includes(key)) continue;
    out.options.push(option);
    out.keys.push(key);
  }
  return out;
}

function pairsOf(columns: readonly number[][], keys: readonly string[]): Pair[] {
  const pairs: Pair[] = [];
  for (const [i, hi] of keys.entries())
    for (const [j, lo] of keys.entries()) {
      if (j <= i) continue;
      const diffs = (columns[i] ?? []).map((v, s) => v - (columns[j]?.[s] ?? 0));
      pairs.push({ hi, lo, gap: meanOf(diffs), se: spreadOf(diffs) / Math.sqrt(Math.max(1, diffs.length)) });
    }
  return pairs;
}

async function labelsOf(root: Root, { options, keys }: Keyed, base: number): Promise<Labels> {
  const columns = await playouts({ root, options, seeds: seedsFrom(base, 0, settings.samples), cut });
  const rival = bestRival(columns);
  const fresh = await gapOf({ root, options, seeds: seedsFrom(base, settings.samples, settings.samples), cut }, columns, rival);
  const [planner, rivalKey] = [keys[0] ?? "", keys[rival] ?? ""];
  const same = (p: Pair) => (p.hi === planner && p.lo === rivalKey) || (p.hi === rivalKey && p.lo === planner);
  const plain = pairsOf(columns, keys);
  const pairs = fresh.se > 0 ? [{ hi: rivalKey, lo: planner, gap: fresh.gap, se: fresh.se }, ...plain.filter((p) => !same(p))] : plain;
  return { means: Object.fromEntries(keys.map((key, k) => [key, meanOf(columns[k] ?? [])])), pairs };
}

async function hardPick(root: Root, { options, keys }: Keyed, base: number): Promise<string | null> {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  const point = await enumerateDecision(game, null);
  const hard = createSearchCoach({ budget: { ...withoutDeadline(BUDGETS.hard), samples: settings.hardSamples } });
  const choice = await hard.choose({ game, snapshot: game.snapshot(), point, rng: createCoachRng(base) });
  const k = options.findIndex((option) => option.index === choice.index);
  return keys[k] ?? null;
}

interface Logging {
  root: Root;
  seed: number;
  k: number;
}

async function logBoard({ root, seed, k }: Logging, gameType: string): Promise<Logged | null> {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  const point = await enumerateDecision(game, null);
  const found = shortlist({ game, point }, plannerWeights({ game, point }, PLANNER), settings.options);
  const options = keyed(found, readBoard(game, root.us));
  if (options.options.length < 2) return null;
  const base = sampleSeed(seed, k);
  const labels = await labelsOf(root, options, base);
  const save = JSON.stringify(root.save);
  return {
    id: `${String(seed)}/${String(k)}`,
    seed,
    gameType,
    us: root.us,
    save,
    labels,
    hard: await hardPick(root, options, base),
    options: await priceBoard({ save, us: root.us, theta: NO_THETA, keep: options.keys }, "rows"),
  };
}

async function logMatch(seed: number): Promise<Logged[]> {
  const gameType = types[seed % types.length] ?? "sevens";
  const sampled = await sampleBoards({ gameType, seed, pairing: Math.floor(seed / types.length), perGame: settings.perGame });
  const out: Logged[] = [];
  for (const [k, root] of sampled.boards.entries()) {
    const logged = await logBoard({ root, seed, k }, gameType);
    if (logged) out.push(logged);
  }
  return out;
}

const { common } = seedCommand({ ...values, "game-type": types[0] }, import.meta.url);
await runSeeds({
  ...common,
  label: "logged",
  settings,
  play: logMatch,
  merge: (files) => `${files.flatMap((file) => readLoggedPart(file).map((logged) => JSON.stringify(logged))).join("\n")}\n`,
});
