import { appendFileSync, readFileSync, readdirSync } from "node:fs";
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

function variants(refit: EvaluationWeights | null, samples: number): Variant[] {
  const shared = 0x5eed;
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
      .filter((root) => root.seed % 10 === 0)
  );
}

function flag(args: readonly string[], name: string, fallback: string): string {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : (args[at + 1] ?? fallback);
}

function readSettings(args: readonly string[]) {
  const dir = flag(args, "roots", "");
  const out = flag(args, "out", "");
  if (!dir || !out)
    throw new Error("usage: gate.ts --roots <data dir> --out <file> [--per-type 130] [--shard 0 --shards 1] [--samples 8] [--refit weights.json]");
  const refitFile = flag(args, "refit", "");
  return {
    dir,
    out,
    perType: Number(flag(args, "per-type", "130")),
    shard: Number(flag(args, "shard", "0")),
    shards: Number(flag(args, "shards", "1")),
    samples: Number(flag(args, "samples", "8")),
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

const settings = readSettings(process.argv.slice(2));
const chosen = pickRoots(readRoots(settings.dir), settings.perType).filter(
  (_, i) => i % settings.shards === settings.shard
);
const list = variants(asWeights(settings.refit), settings.samples);
for (const root of chosen) {
  const options = await searchable(root);
  if (options < 2) continue;
  const picks: Record<string, { index: number; ms: number }> = {};
  for (const variant of list) picks[variant.name] = await decide(root, variant);
  appendFileSync(
    settings.out,
    JSON.stringify({ seed: root.seed, gameType: root.gameType, options, picks }) + "\n"
  );
}
