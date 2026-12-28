import { fork } from "node:child_process";
import * as fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import type { Coach, CoachContext } from "../../src/simulation/coach";
import { heuristicCoach } from "../../src/simulation/coaches/heuristic";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { STANDARD_VARIETY } from "../../src/simulation/ai/gamePlans";
import { BUDGETS, type SearchBudget, createSearchCoach, withoutDeadline } from "../../src/simulation/ai/search";
import { type FourCoaches, type FourSeatRun, runFourSeatMatch } from "../../src/simulation/fourSeat";
import { rostersFor } from "../../src/simulation/commands/fourSeat";
import { BLOCKING } from "../../src/simulation/commands/run";
import { EVALUATION_WEIGHTS } from "../../src/simulation/ai/evaluationWeights";
import { type EvaluationWeights, FEATURES } from "../../src/simulation/ai/evaluate";
import type { CoachRng } from "../../src/simulation/rng";
import { watchLead } from "./clearLead";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const COACHES = [
  "planner",
  "standard",
  "hard",
  "hard-untimed",
  "hard-full",
  "hard-hand-set",
  "hard-fitted",
  "legend",
  "heuristic",
] as const;
type CoachName = (typeof COACHES)[number];

interface Options {
  readonly games: number;
  readonly seed: number;
  readonly workers: number;
  readonly coach: CoachName;
  readonly vs: CoachName;
  readonly out: string;
  readonly fitted: EvaluationWeights | null;
  readonly paired: boolean;
  readonly playAll: boolean;
  readonly trace: string | undefined;
}

const searchSchema = z.tuple([z.string(), z.number()]);

const timingSchema = z.object({
  decisions: z.number(),
  totalMs: z.number(),
  maxMs: z.number(),
  searches: z.array(searchSchema).default([]),
});

const matchResultSchema = z.object({
  seed: z.number(),
  coachSeats: z.array(z.number()).readonly(),
  phase: z.string(),
  steps: z.number(),
  places: z.array(z.number()).readonly(),
  points: z.array(z.number()).readonly(),
  touchdowns: z.array(z.number()).readonly(),
  blocking: z.array(z.string()).readonly(),
  refused: z.number(),
  timing: z.object({ coach: timingSchema, vs: timingSchema }),
});

const benchFileSchema = z.object({ results: z.array(matchResultSchema) });

type Timing = z.infer<typeof timingSchema>;
type Search = z.infer<typeof searchSchema>;
type MatchResult = z.infer<typeof matchResultSchema>;

const HAND_SET_DEATHBOWL_WEIGHTS = { ...EVALUATION_WEIGHTS, leaderGap: 0.1, centre: 0.03 };

const DEADLINE_MS = BUDGETS.hard.deadlineMs;

const SEARCH_BUDGETS = {
  hard: BUDGETS.hard,
  legend: BUDGETS.legend,
  "hard-untimed": withoutDeadline(BUDGETS.hard),
  "hard-full": { ...BUDGETS.hard.deathbowl, deadlineMs: DEADLINE_MS },
} satisfies Partial<Record<CoachName, SearchBudget>>;

type SearchName = keyof typeof SEARCH_BUDGETS;

const searchName = (name: CoachName): name is SearchName => Object.hasOwn(SEARCH_BUDGETS, name);

const SEATS = [0, 1, 2, 3] as const;

const SEAT_PAIRS = [
  [0, 2],
  [1, 3],
  [0, 1],
  [2, 3],
  [1, 2],
  [3, 0],
] as const;

const fittedModule = z.object({
  DEATHBOWL_EVALUATION_WEIGHTS: z.record(z.enum(["bias", ...FEATURES] as const), z.number()),
});

async function loadFitted(file: string | undefined): Promise<EvaluationWeights | null> {
  if (file === undefined) return null;
  const loaded: unknown = await import(path.resolve(file));
  return fittedModule.parse(loaded).DEATHBOWL_EVALUATION_WEIGHTS;
}

function makeCoach(name: CoachName, fitted: EvaluationWeights | null): Coach {
  const search = (budget: SearchBudget, evaluation?: EvaluationWeights) =>
    createSearchCoach({ name, budget, ...(evaluation && { evaluation }) });
  if (searchName(name)) return search(SEARCH_BUDGETS[name]);
  switch (name) {
    case "planner":
      return createPlannerCoach();
    case "standard":
      return createPlannerCoach({ name, variety: STANDARD_VARIETY });
    case "hard-hand-set":
      return search(BUDGETS.hard, HAND_SET_DEATHBOWL_WEIGHTS);
    case "hard-fitted":
      if (!fitted) throw new Error("hard-fitted needs --fitted <evaluationWeights.deathbowl.ts>");
      return search(BUDGETS.hard, fitted);
    case "heuristic":
      return heuristicCoach;
  }
}

function turnOf(game: CoachContext["game"]): string {
  const { turn } = game.ctx.gameService.getState();
  return `${String(turn.isHalf2)}:${String(turn.turnNumber)}:${turn.teamId}`;
}

interface Side {
  readonly timing: Timing;
  readonly trace: (search: Search) => void;
}

const SEARCH_SEED_RANGE = 2_147_483_647;

interface SearchClock {
  startedAt: number | null;
}

function clocked(rng: CoachRng, clock: SearchClock): CoachRng {
  return {
    next: () => rng.next(),
    int(maxExclusive) {
      if (maxExclusive === SEARCH_SEED_RANGE) clock.startedAt ??= performance.now();
      return rng.int(maxExclusive);
    },
    pick: (items) => rng.pick(items),
  };
}

function timedCoach(name: CoachName, fitted: EvaluationWeights | null, { timing, trace }: Side): Coach {
  const coach = makeCoach(name, fitted);
  return {
    name: coach.name,
    async choose(context) {
      const turn = turnOf(context.game);
      const clock: SearchClock = { startedAt: null };
      const started = performance.now();
      const choice = await coach.choose({ ...context, rng: clocked(context.rng, clock) });
      const ended = performance.now();
      timing.decisions++;
      timing.totalMs += ended - started;
      timing.maxMs = Math.max(timing.maxMs, ended - started);
      if (clock.startedAt === null) return choice;
      const search: Search = [turn, ended - clock.startedAt];
      timing.searches.push(search);
      trace(search);
      return choice;
    },
  };
}

const bySeedThenSeats = (a: MatchResult, b: MatchResult) =>
  a.seed - b.seed || (a.coachSeats[0] ?? 0) - (b.coachSeats[0] ?? 0);

const newTiming = (): Timing => ({ decisions: 0, totalMs: 0, maxMs: 0, searches: [] });

function seatsFor(seed: number): readonly number[] {
  return SEAT_PAIRS[seed % SEAT_PAIRS.length] ?? SEAT_PAIRS[0];
}

function summarise(seed: number, coachSeats: readonly number[], run: FourSeatRun) {
  const blocking = run.findings.filter((found) => BLOCKING.has(found.kind));
  return {
    seed,
    coachSeats,
    phase: run.final.phase,
    steps: run.steps,
    places: run.places,
    points: run.points,
    touchdowns: run.touchdowns,
    blocking: blocking.map((found) => `${found.kind}/${found.key}`),
    refused: run.findings.length - blocking.length,
  };
}

function fixture(options: Options, index: number): { seed: number; coachSeats: readonly number[] } {
  if (!options.paired) return { seed: options.seed + index, coachSeats: seatsFor(options.seed + index) };
  const seed = options.seed + Math.floor(index / 2);
  const pair: readonly number[] = seatsFor(seed);
  return { seed, coachSeats: index % 2 === 0 ? pair : SEATS.filter((seat) => !pair.includes(seat)) };
}

async function playMatch(options: Options, index: number): Promise<MatchResult> {
  const { seed, coachSeats } = fixture(options, index);
  const timing = { coach: newTiming(), vs: newTiming() };
  const side = (which: "coach" | "vs"): Side => ({
    timing: timing[which],
    trace: ([turn, ms]) => {
      if (!options.trace) return;
      const line = { seed, coachSeats, side: which, coach: options[which], turn, ms: Math.round(ms) };
      fs.appendFileSync(options.trace, `${JSON.stringify(line)}\n`);
    },
  });
  const coach = timedCoach(options.coach, options.fitted, side("coach"));
  const vs = timedCoach(options.vs, options.fitted, side("vs"));
  const at = (seat: number) => (coachSeats.includes(seat) ? coach : vs);
  const coaches: FourCoaches = [at(0), at(1), at(2), at(3)];
  const run = await runFourSeatMatch({ seed, rosters: rostersFor(seed), coaches });
  return { ...summarise(seed, coachSeats, run), timing };
}

async function worker(options: Options, shard: number): Promise<void> {
  for (let index = shard; index < options.games; index += options.workers) {
    const result = await playMatch(options, index);
    process.send?.({ result });
  }
}

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

const sideOf = (result: MatchResult, seat: number) => (result.coachSeats.includes(seat) ? "coach" : "vs");

function sideMean(result: MatchResult, side: "coach" | "vs", count: (seat: number) => number): number {
  return mean([0, 1, 2, 3].filter((seat) => sideOf(result, seat) === side).map((seat) => count(seat)));
}

function placeGain(result: MatchResult): number {
  const placeOf = (seat: number) => result.places[seat] ?? 4;
  return sideMean(result, "vs", placeOf) - sideMean(result, "coach", placeOf);
}

function watchPairs({ paired, playAll, games, seed: first }: Options) {
  const watch = watchLead(Math.ceil(games / 2));
  const waiting = new Map<number, number>();
  return {
    enough(result: MatchResult): boolean {
      if (!paired || playAll) return false;
      const other = waiting.get(result.seed);
      waiting.set(result.seed, placeGain(result));
      return other !== undefined && watch.record(result.seed - first, (other + placeGain(result)) / 2);
    },
    counts: ({ seed }: MatchResult) => !paired || seed < first + watch.counted(),
  };
}

function runWorkers(options: Options): Promise<MatchResult[]> {
  const results: MatchResult[] = [];
  const pairs = watchPairs(options);
  const stopping = new AbortController();
  const started = Date.now();
  const script = process.argv[1] ?? "scripts/coach/four-seat-bench.ts";
  const shards = Array.from({ length: Math.min(options.workers, options.games) }, (_, shard) =>
    new Promise<void>((resolve, reject) => {
      const child = fork(script, [...process.argv.slice(2), "--shard", String(shard)], {
        execArgv: process.execArgv,
      });
      stopping.signal.addEventListener("abort", () => child.kill());
      child.on("message", (message: { result: MatchResult }) => {
        results.push(message.result);
        if (pairs.enough(message.result)) stopping.abort();
        const seconds = ((Date.now() - started) / 1000).toFixed(0);
        process.stderr.write(`\r${String(results.length)}/${String(options.games)} matches, ${seconds}s`);
      });
      child.on("error", reject);
      child.on("exit", (code) => {
        if (code === 0 || stopping.signal.aborted) resolve();
        else reject(new Error(`worker ${String(shard)} exited with code ${String(code)}`));
      });
    })
  );
  return Promise.all(shards).then(() => {
    const kept = results.filter((result) => pairs.counts(result)).sort(bySeedThenSeats);
    if (stopping.signal.aborted)
      process.stderr.write(`\nstopped early: clear after ${String(kept.length)} of ${String(options.games)} matches`);
    return kept;
  });
}

function interval(values: readonly number[]) {
  const centre = mean(values);
  const variance = values.reduce((sum, value) => sum + (value - centre) ** 2, 0) / Math.max(1, values.length - 1);
  const half = 1.96 * Math.sqrt(variance / Math.max(1, values.length));
  return { mean: centre, low: centre - half, high: centre + half };
}

function seedMeans(results: readonly MatchResult[], values: readonly number[]): number[] {
  const bySeed = new Map<number, number[]>();
  for (const [index, result] of results.entries()) {
    bySeed.set(result.seed, [...(bySeed.get(result.seed) ?? []), values[index] ?? 0]);
  }
  return [...bySeed.values()].map((group) => mean(group));
}

function cutByBank(searches: readonly Search[]): number {
  let turn = "";
  let saved = 0;
  let cut = 0;
  for (const [key, took] of searches) {
    if (key !== turn) [turn, saved] = [key, DEADLINE_MS];
    const allowed = DEADLINE_MS + Math.min(saved, DEADLINE_MS);
    if (took > allowed) cut++;
    saved = Math.max(0, saved + DEADLINE_MS - Math.min(took, allowed));
  }
  return cut;
}

function searchTiming(results: readonly MatchResult[], side: "coach" | "vs") {
  const ms = results.flatMap((result) => result.timing[side].searches.map(([, took]) => took)).sort((a, b) => a - b);
  const count = Math.max(1, ms.length);
  const at = (share: number) => ms[Math.min(ms.length - 1, Math.floor(share * ms.length))] ?? 0;
  const middle = ms.length / 2;
  const median = Number.isSafeInteger(middle) ? ((ms[middle - 1] ?? 0) + (ms[middle] ?? 0)) / 2 : at(0.5);
  return {
    searches: ms.length,
    meanMs: mean(ms),
    medianMs: median,
    p90Ms: at(0.9),
    p99Ms: at(0.99),
    maxMs: at(1),
    over1500: ms.filter((took) => took > DEADLINE_MS).length / count,
    cutWithBank: results.reduce((sum, result) => sum + cutByBank(result.timing[side].searches), 0) / count,
  };
}

function timingOf(results: readonly MatchResult[], side: "coach" | "vs") {
  const decisions = results.reduce((sum, result) => sum + result.timing[side].decisions, 0);
  const totalMs = results.reduce((sum, result) => sum + result.timing[side].totalMs, 0);
  const maxMs = Math.max(0, ...results.map((result) => result.timing[side].maxMs));
  return { decisions, meanMs: totalMs / Math.max(1, decisions), maxMs, search: searchTiming(results, side) };
}

function report(options: Options, results: readonly MatchResult[]) {
  const placeOf = (result: MatchResult) => (seat: number) => result.places[seat] ?? 4;
  const pointsOf = (result: MatchResult) => (seat: number) => result.points[seat] ?? 0;
  return {
    coach: options.coach,
    vs: options.vs,
    matches: results.length,
    seeds: new Set(results.map((result) => result.seed)).size,
    fullTime: results.filter((result) => result.phase === "GAME_OVER").length,
    meanPlace: {
      coach: mean(results.map((result) => sideMean(result, "coach", placeOf(result)))),
      vs: mean(results.map((result) => sideMean(result, "vs", placeOf(result)))),
    },
    placeGain: interval(seedMeans(results, results.map((result) => placeGain(result)))),
    meanPoints: {
      coach: mean(results.map((result) => sideMean(result, "coach", pointsOf(result)))),
      vs: mean(results.map((result) => sideMean(result, "vs", pointsOf(result)))),
    },
    pointsPerSeat: [0, 1, 2, 3].map((seat) => mean(results.map((result) => result.points[seat] ?? 0))),
    touchdownsPerSeat: [0, 1, 2, 3].map((seat) => mean(results.map((result) => result.touchdowns[seat] ?? 0))),
    blocking: results.flatMap((result) => result.blocking.map((found) => `seed ${String(result.seed)}: ${found}`)),
    refused: results.reduce((sum, result) => sum + result.refused, 0),
    timing: { coach: timingOf(results, "coach"), vs: timingOf(results, "vs") },
  };
}

function coachName(value: string): CoachName {
  const name = COACHES.find((known) => known === value);
  if (!name) throw new Error(`unknown coach "${value}" (${COACHES.join(" | ")})`);
  return name;
}

async function parseOptions(): Promise<{ options: Options; shard: number | undefined; merge: readonly string[] }> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      games: { type: "string", default: "200" },
      seed: { type: "string", default: "1" },
      workers: { type: "string", default: "4" },
      coach: { type: "string", default: "planner" },
      vs: { type: "string", default: "heuristic" },
      out: { type: "string", default: "sim-results/four-seat-bench.json" },
      shard: { type: "string" },
      fitted: { type: "string" },
      paired: { type: "boolean", default: false },
      "play-all": { type: "boolean", default: false },
      trace: { type: "string" },
    },
  });
  const options: Options = {
    games: Number(values.games),
    seed: Number(values.seed),
    workers: Number(values.workers),
    coach: coachName(values.coach),
    vs: coachName(values.vs),
    out: values.out,
    fitted: await loadFitted(values.fitted),
    paired: values.paired,
    playAll: values["play-all"],
    trace: values.trace,
  };
  return { options, shard: values.shard === undefined ? undefined : Number(values.shard), merge: positionals };
}

function merged(files: readonly string[]): MatchResult[] {
  return files
    .flatMap((file) => parseJson(fs.readFileSync(file, "utf8"), benchFileSchema).results)
    .sort(bySeedThenSeats);
}

async function main(): Promise<void> {
  const { options, shard, merge } = await parseOptions();
  if (shard !== undefined) {
    await worker(options, shard);
    return;
  }
  const results = merge.length > 0 ? merged(merge) : await runWorkers(options);
  const summary = report(options, results);
  fs.mkdirSync(path.dirname(options.out), { recursive: true });
  fs.writeFileSync(options.out, `${JSON.stringify({ summary, results }, null, 2)}\n`);
  process.stderr.write(`\n${JSON.stringify(summary, null, 2)}\n`);
}

await main();
