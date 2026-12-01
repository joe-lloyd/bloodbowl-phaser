import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { GAME_TYPES, type GameType } from "../../src/game/variants/gameTypes";
import type { Judgement, LabKind, LabResult } from "../boundary/schemas";

const DRAWS = 2000;
const FEWEST_BLOCKS = 5;

const overallSchema = z.object({
  games: z.number(),
  points: z.number(),
  ci: z.tuple([z.number(), z.number()]),
});
const rosterSchema = z.object({
  roster: z.string(),
  games_per_policy: z.number(),
  points_delta: z.number(),
});
const summarySchema = z.object({
  comparisons: z.object({ overall: overallSchema }),
  rosters: z.array(rosterSchema),
});

const teamGameSchema = z.object({
  block: z.string(),
  policy: z.enum(["candidate", "frozen"]),
  roster: z.string(),
  points: z.coerce.number(),
});
type TeamGame = z.infer<typeof teamGameSchema>;

interface Sums {
  candidate: number;
  candidates: number;
  frozen: number;
  frozens: number;
}

function teamGames(csv: string): TeamGame[] {
  const [header = "", ...lines] = csv.trim().split("\n");
  const columns = header.split(",");
  return lines.map((line) => {
    const cells = line.split(",");
    return teamGameSchema.parse(
      Object.fromEntries(columns.map((name, i) => [name, cells[i]]))
    );
  });
}

function rosterSums(rows: readonly TeamGame[], roster: string): Sums[] {
  const blocks = new Map<string, Sums>();
  for (const row of rows) {
    if (row.roster !== roster) continue;
    const sums = blocks.get(row.block) ?? {
      candidate: 0,
      candidates: 0,
      frozen: 0,
      frozens: 0,
    };
    if (row.policy === "candidate") {
      sums.candidate += row.points;
      sums.candidates++;
    } else {
      sums.frozen += row.points;
      sums.frozens++;
    }
    blocks.set(row.block, sums);
  }
  return [...blocks.values()];
}

function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function change(blocks: readonly Sums[]): number | null {
  let candidate = 0,
    candidates = 0,
    frozen = 0,
    frozens = 0;
  for (const sums of blocks) {
    candidate += sums.candidate;
    candidates += sums.candidates;
    frozen += sums.frozen;
    frozens += sums.frozens;
  }
  if (candidates === 0 || frozens === 0) return null;
  return candidate / candidates - frozen / frozens;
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

const share = (points: number) => 2 * (points - 0.5);

export function readLabResult(
  folder: string,
  stage: string,
  gameType: GameType
): LabResult {
  const summary = parseJson(
    readFileSync(path.join(folder, "summary.json"), "utf8"),
    summarySchema
  );
  const rows = teamGames(
    readFileSync(path.join(folder, "team-games.csv"), "utf8")
  );
  const { overall } = summary.comparisons;
  return {
    kind: "lab",
    stage,
    gameType,
    games: overall.games,
    pooled: {
      value: share(overall.points),
      low: share(overall.ci[0]),
      high: share(overall.ci[1]),
    },
    rosters: summary.rosters.map(
      ({ roster, games_per_policy, points_delta }) => {
        const blocks = rosterSums(rows, roster);
        return {
          roster,
          games: games_per_policy,
          blocks: blocks.length,
          change: points_delta,
          interval: blockInterval(blocks, change),
        };
      }
    ),
  };
}

export interface JudgedRun {
  id: string;
  kind: LabKind;
  startedAt: string;
  result: LabResult;
}

const preferred = (a: JudgedRun, b: JudgedRun) =>
  Number(a.kind === "pilot") - Number(b.kind === "pilot") ||
  b.startedAt.localeCompare(a.startedAt);

function pool(results: readonly LabResult[]): Judgement["pooled"] {
  const games = results.reduce((sum, r) => sum + r.games, 0);
  if (games === 0) return null;
  const weight = (r: LabResult) => r.games / games;
  const value = results.reduce((sum, r) => sum + weight(r) * r.pooled.value, 0);
  const spread = Math.sqrt(
    results.reduce(
      (sum, r) => sum + (weight(r) * (r.pooled.high - r.pooled.low)) ** 2,
      0
    )
  );
  return { value, low: value - spread / 2, high: value + spread / 2 };
}

function blockersOf({ gameType, pooled, rosters }: LabResult) {
  const below = rosters.flatMap(({ roster, change, interval }) =>
    interval && interval.high < 0
      ? { gameType, roster, change: { value: change, ...interval } }
      : []
  );
  return [
    ...(pooled.high < 0 ? [{ gameType, roster: null, change: pooled }] : []),
    ...below,
  ];
}

export function judge(
  candidate: string,
  runs: readonly JudgedRun[]
): Judgement {
  const gameTypes = GAME_TYPES.map((gameType) => {
    const [best] = runs
      .filter((run) => run.result.gameType === gameType)
      .sort(preferred);
    return {
      gameType,
      run: best ? { id: best.id, kind: best.kind } : null,
      result: best?.result ?? null,
    };
  });
  const results = gameTypes.flatMap(({ result }) => result ?? []);
  const pooled = pool(results);
  const blockers = results.flatMap((result) => blockersOf(result));
  return {
    candidate,
    gameTypes,
    pooled,
    verdict: verdictOf(blockers.length, results.length, pooled),
    blockers,
  };
}

function verdictOf(
  blockers: number,
  judged: number,
  pooled: Judgement["pooled"]
): Judgement["verdict"] {
  if (blockers > 0) return "fails";
  if (judged < GAME_TYPES.length) return "incomplete";
  return (pooled?.value ?? 0) < 0 ? "fails" : "passes";
}
