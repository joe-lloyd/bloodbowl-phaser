import { execFileSync } from "node:child_process";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { GAME_TYPES, type GameType } from "../../src/game/variants/gameTypes";
import {
  type Judgement,
  type LabKind,
  type LabResult,
  TUNABLE_ROSTERS,
} from "../boundary/schemas";

const DRAWS = 2000;
const FEWEST_BLOCKS = 5;

function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function blockInterval<Block>(
  blocks: readonly Block[],
  statistic: (sample: readonly Block[]) => number | null
): { low: number; high: number } | null {
  if (blocks.length < FEWEST_BLOCKS) return null;
  const draw = random(714);
  const values: number[] = [];
  for (let i = 0; i < DRAWS; i++) {
    const sample = blocks.flatMap(
      () => blocks[Math.floor(draw() * blocks.length)] ?? []
    );
    const value = statistic(sample);
    if (value !== null) values.push(value);
  }
  values.sort((a, b) => a - b);
  const at = (share: number) =>
    values[Math.max(0, Math.floor(share * values.length) - 1)] ?? 0;
  return { low: at(0.025), high: at(0.975) };
}

const SCORE = path.resolve(
  import.meta.dirname,
  "../../scripts/coach/policy-study/score.py"
);

const estimate = z.object({
  teamMatches: z.number(),
  blocks: z.number(),
  change: z.number(),
  low: z.number(),
  high: z.number(),
});
const gameTypeRow = estimate.extend({
  gameType: z.enum(GAME_TYPES),
  games: z.number(),
});
const replicationRow = estimate.extend({ stands: z.boolean() });
const bucketRow = estimate.extend({
  id: z.string(),
  label: z.string(),
  scored: z.boolean(),
  flagged: z.boolean(),
  rosters: z.array(z.enum(TUNABLE_ROSTERS)),
  replication: replicationRow.nullable(),
});
const rosterRow = estimate.extend({ roster: z.string() });
const scoreSchema = z.object({
  pooled: estimate.extend({ games: z.number() }),
  gameTypes: z.array(gameTypeRow),
  buckets: z.array(bucketRow),
  rosters: z.array(rosterRow),
  verdict: z.enum(["passes", "fails", "replicate"]),
  reasons: z.array(z.string()),
});
type Score = z.infer<typeof scoreSchema>;
type Estimate = z.infer<typeof estimate>;

function score(
  folders: readonly string[],
  replications: ReadonlyMap<string, readonly string[]> = new Map()
): Score {
  const replicated = [...replications].flatMap(([bucket, dirs]) =>
    dirs.flatMap((dir) => ["--replication", `${bucket}=${dir}`])
  );
  const out = execFileSync(
    "python3",
    ["-B", SCORE, "--json", ...folders, ...replicated],
    { encoding: "utf8" }
  );
  return parseJson(out, scoreSchema);
}

const spread = ({ change, low, high }: Estimate) => ({
  value: change,
  low,
  high,
});

const bucketOf = (bucket: Score["buckets"][number]) => ({
  id: bucket.id,
  label: bucket.label,
  games: bucket.teamMatches,
  change: spread(bucket),
  scored: bucket.scored,
  flagged: bucket.flagged,
  rosters: bucket.rosters,
});

const replicationOf = ({ replication }: Score["buckets"][number]) =>
  replication && {
    games: replication.teamMatches,
    change: spread(replication),
    stands: replication.stands,
  };

export function readLabResult(
  folder: string,
  stage: string,
  gameType: GameType
): LabResult {
  const result = score([folder]);
  return {
    kind: "lab",
    stage,
    gameType,
    games: result.pooled.games,
    pooled: spread(result.pooled),
    buckets: result.buckets.map((b) => bucketOf(b)),
    rosters: result.rosters.map((r) => ({
      roster: r.roster,
      games: r.teamMatches,
      blocks: r.blocks,
      change: r.change,
      interval: { low: r.low, high: r.high },
    })),
  };
}

export interface JudgedRun {
  id: string;
  kind: LabKind;
  startedAt: string;
  folder: string;
  gameType: GameType;
  replicates: string | null;
}

const preferred = (a: JudgedRun, b: JudgedRun) =>
  Number(a.kind === "pilot") - Number(b.kind === "pilot") ||
  b.startedAt.localeCompare(a.startedAt);

function newestPerType(runs: readonly JudgedRun[]) {
  return GAME_TYPES.flatMap((gameType) =>
    runs
      .filter((run) => run.gameType === gameType)
      .sort(preferred)
      .slice(0, 1)
  );
}

function replicationsOf(runs: readonly JudgedRun[]) {
  const buckets = new Set(runs.flatMap((run) => run.replicates ?? []));
  return new Map(
    [...buckets].map((bucket) => [
      bucket,
      newestPerType(runs.filter((run) => run.replicates === bucket)).map(
        (run) => run.folder
      ),
    ])
  );
}

export function judge(
  candidate: string,
  runs: readonly JudgedRun[]
): Judgement {
  const main = newestPerType(runs.filter((run) => run.replicates === null));
  const result =
    main.length > 0
      ? score(
          main.map((run) => run.folder),
          replicationsOf(runs)
        )
      : null;
  const gameTypes = GAME_TYPES.map((gameType) => {
    const run = main.find((r) => r.gameType === gameType);
    const row = result?.gameTypes.find((r) => r.gameType === gameType);
    return {
      gameType,
      run: run ? { id: run.id, kind: run.kind } : null,
      games: row?.games ?? 0,
      change: row ? spread(row) : null,
    };
  });
  return {
    candidate,
    gameTypes,
    pooled: result ? spread(result.pooled) : null,
    buckets:
      result?.buckets.map((b) => ({
        ...bucketOf(b),
        replication: replicationOf(b),
      })) ?? [],
    verdict: verdictOf(result, main.length),
    reasons: result?.reasons ?? [],
  };
}

function verdictOf(result: Score | null, judged: number): Judgement["verdict"] {
  if (result?.verdict === "fails") return "fails";
  if (result === null || judged < GAME_TYPES.length) return "incomplete";
  return result.verdict;
}
