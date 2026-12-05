import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { matchSaveSchema } from "../../../src/boundary/schemas/MatchSave";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { type Coach } from "../../../src/simulation/coach";
import { type EvaluationWeights, evaluate } from "../../../src/simulation/ai/evaluate";
import {
  BUDGETS,
  type HandOverValue,
  createSearchCoach,
  shortlist,
} from "../../../src/simulation/ai/search";
import { EVALUATION_WEIGHTS } from "../../../src/simulation/ai/evaluationWeights";
import { valueNetScore } from "../../../src/simulation/ai/valueNet";
import { DEFAULT_WEIGHTS } from "../../../src/simulation/ai/weights";
import { createCoachRng } from "../../../src/simulation/rng";
import { GAME_TYPES } from "../../../src/game/variants/gameTypes";
import { flag } from "./flag";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const rootSchema = z.object({
  seed: z.number(),
  gameType: z.enum(GAME_TYPES),
  teamId: z.string(),
  save: matchSaveSchema,
});
type Root = z.infer<typeof rootSchema>;

const refitSchema = z.record(z.string(), z.number());

interface Variant {
  name: string;
  samples: number;
  handOver?: HandOverValue;
  rngSeed: number;
}

const SHARED_DICE = 0x5eed;

function equalTime(refit: EvaluationWeights | null, samples: number, cut: number): Variant[] {
  const list: Variant[] = [
    { name: "full", samples, rngSeed: SHARED_DICE },
    { name: `net${String(cut)}`, samples: cut, handOver: valueNetScore, rngSeed: SHARED_DICE },
  ];
  if (refit) list.push({ name: `refit${String(cut)}`, samples: cut, handOver: (board) => evaluate(board, refit), rngSeed: SHARED_DICE });
  return list;
}

function variants(refit: EvaluationWeights | null, samples: number): Variant[] {
  const shared = SHARED_DICE;
  const list: Variant[] = [
    { name: "reference", samples: 32, rngSeed: 0x7e7 },
    { name: "full", samples, rngSeed: shared },
    { name: "net", samples, handOver: valueNetScore, rngSeed: shared },
    { name: "linear", samples, handOver: (board) => evaluate(board), rngSeed: shared },
  ];
  if (refit) list.push({ name: "refit", samples, handOver: (board) => evaluate(board, refit), rngSeed: shared });
  return list;
}

function coachFor(variant: Variant): Coach {
  return createSearchCoach({
    budget: { samples: variant.samples, options: BUDGETS.hard.options },
    ...(variant.handOver && { handOver: variant.handOver }),
  });
}

async function decide(root: Root, variant: Variant) {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  const point = await enumerateDecision(game, null);
  const started = performance.now();
  const choice = await coachFor(variant).choose({
    game,
    get snapshot() {
      return game.snapshot();
    },
    point,
    rng: createCoachRng(variant.rngSeed ^ root.seed),
  });
  return { index: choice.index, ms: performance.now() - started };
}

async function searchable(root: Root): Promise<number> {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  const point = await enumerateDecision(game, null);
  if (point.teamId !== root.teamId || point.pending) return 0;
  return shortlist({ game, point }, DEFAULT_WEIGHTS, BUDGETS.hard.options).length;
}

function readRoots(dir: string): Root[] {
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith("roots.jsonl"));
  files.sort();
  return files.flatMap((file) =>
    readFileSync(path.join(dir, file), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => parseJson(line, rootSchema))
      .filter((root) => root.seed % 10 < 2)
  );
}

function readSettings(args: readonly string[]) {
  const dir = flag(args, "roots", "");
  const out = flag(args, "out", "");
  if (!dir || !out)
    throw new Error("usage: gate.ts --roots <data dir> --out <file> [--per-type 130] [--shard 0 --shards 1] [--samples 8] [--refit weights.json] [--equal-time 24]");
  const refitFile = flag(args, "refit", "");
  return {
    dir,
    out,
    perType: Number(flag(args, "per-type", "130")),
    shard: Number(flag(args, "shard", "0")),
    shards: Number(flag(args, "shards", "1")),
    samples: Number(flag(args, "samples", "8")),
    cut: Number(flag(args, "equal-time", "0")),
    refit: refitFile ? parseJson(readFileSync(refitFile, "utf8"), refitSchema) : null,
  };
}

function asWeights(refit: Record<string, number> | null): EvaluationWeights | null {
  if (!refit) return null;
  return { ...EVALUATION_WEIGHTS, ...refit };
}

function pickRoots(roots: Root[], perType: number): Root[] {
  return GAME_TYPES.flatMap((type) => {
    const ofType = roots.filter((root) => root.gameType === type);
    const stride = Math.max(1, Math.floor(ofType.length / perType));
    return ofType.filter((_, i) => i % stride === 0).slice(0, perType);
  });
}

const doneSchema = z.object({ root: z.number() });

function finished(out: string): Set<number> {
  if (!existsSync(out)) return new Set();
  const lines = readFileSync(out, "utf8").split("\n").filter(Boolean);
  return new Set(lines.map((line) => parseJson(line, doneSchema).root));
}

async function judge(root: Root, list: readonly Variant[]) {
  const options = await searchable(root);
  if (options < 2) return { options };
  const picks: Record<string, { index: number; ms: number }> = {};
  for (const variant of list) picks[variant.name] = await decide(root, variant);
  return { options, picks };
}

const settings = readSettings(process.argv.slice(2));
const done = finished(settings.out);
const list =
  settings.cut > 0
    ? equalTime(asWeights(settings.refit), settings.samples, settings.cut)
    : variants(asWeights(settings.refit), settings.samples);
const chosen = pickRoots(readRoots(settings.dir), settings.perType);
for (const [at, root] of chosen.entries()) {
  if (at % settings.shards !== settings.shard || done.has(at)) continue;
  const result = await judge(root, list);
  appendFileSync(
    settings.out,
    JSON.stringify({ root: at, seed: root.seed, gameType: root.gameType, ...result }) + "\n"
  );
}
