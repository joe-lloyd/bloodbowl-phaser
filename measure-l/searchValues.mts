import { appendFileSync, mkdirSync } from "node:fs";
import { createSearchCoach, sampleSeed, scorePlayout, type Playouts, type PlayoutRound } from "../src/simulation/ai/search";
import { createPlayoutMemo } from "../src/simulation/ai/playoutMemo";
import { handOverScore } from "../src/simulation/ai/evaluate";
import { DEFAULT_WEIGHTS } from "../src/simulation/ai/weights";
import { runMatch } from "../src/simulation/runMatch";
import { RosterName } from "../src/types/Team";
import { GameEventNames } from "../src/types/events";
import { DeterministicRNG } from "../src/services/rng/DeterministicRNG";
import type { GameFork, HeadlessGame } from "../src/headless/HeadlessGame";
import { createLuckLedger } from "../scripts/coach/catalogue-study/luck";

let warns = 0;
console.log = () => {};
console.info = () => {};
console.debug = () => {};
console.warn = () => { warns++; };

const [outDir, gameType, seedArg, rateArg, samplesArg, budgetArg, stopArg] = process.argv.slice(2);
const stopAfter = Number(stopArg ?? "0");
let sampledTotal = 0;
const gameSeed = Number(seedArg);
const rate = Number(rateArg ?? "8");
const S = Number(samplesArg ?? "400");
const budget = Number(budgetArg ?? "4");
mkdirSync(outDir!, { recursive: true });
const ROSTERS = Object.values(RosterName);
const file = `${outDir}/${gameType}-${gameSeed}.jsonl`;

type Luck = Record<string, number>;
interface Watch { luck: () => Luck; first: () => Luck | null; call: () => number[] | null; calls: () => number }

function watch(game: HeadlessGame, us: string): Watch {
  const ledger = createLuckLedger(game);
  const mine = game.ctx.teams[0].id === us ? 0 : 1;
  const read = (): Luck => {
    const out: Luck = {};
    for (const t of ledger.snapshot()) {
      const key = `${t.side === mine ? "u" : "t"}|${t.roll}`;
      out[key] = Math.round(((out[key] ?? 0) + t.successes - t.chance) * 1e6) / 1e6;
    }
    return out;
  };
  let first: Luck | null = null;
  const look = () => {
    if (first === null && ledger.snapshot().length > 0) first = read();
  };
  game.ctx.eventBus.on(GameEventNames.DiceRoll, look);
  game.ctx.eventBus.on(GameEventNames.ArmorRolled, look);
  const rng = game.ctx.rng;
  const roll = rng.rollMultipleDice.bind(rng);
  let call: number[] | null = null;
  let calls = 0;
  rng.rollMultipleDice = (count, sides) => {
    const values = roll(count, sides);
    calls++;
    if (call === null) call = [count, sides, ...values];
    return values;
  };
  return { luck: read, first: () => first, call: () => call, calls: () => calls };
}

interface Current { side: number; kind: string; pending: string | null; turn: number | null; half: number | null; nCand: number; fresh: boolean; number: number }
let searchNo = 0;

async function evaluateSearch(round: PlayoutRound, current: Current) {
  const memo = createPlayoutMemo();
  const base = (Math.imul(gameSeed, 31) + current.number * 7919) >>> 0;
  const seeds = Array.from({ length: S }, (_, j) => sampleSeed(base, j));
  const u0 = seeds.map((s) => Math.round(new DeterministicRNG(s).next() * 1e6) / 1e6);
  const options = round.indices.map((index, k) => ({ index, plan: round.plans?.[k], scores: [] as number[], luck: [] as Luck[], first: [] as (Luck | null)[], call: [] as (number[] | null)[], calls: [] as number[], ms: 0 }));
  const t0 = performance.now();
  for (const seed of seeds) {
    for (const option of options) {
      let w: Watch | null = null;
      const t = performance.now();
      const score = await scorePlayout({ root: round.root, us: round.us, index: option.index, seed, w: DEFAULT_WEIGHTS, openingPlan: option.plan, evaluation: undefined, memo, deadlineAt: undefined, handOver: handOverScore, onDice: (g) => { w = watch(g, round.us); } });
      option.ms += performance.now() - t;
      const seen = w as Watch | null;
      option.scores.push(Math.round(score * 1e6) / 1e6);
      option.luck.push(seen ? seen.luck() : {});
      option.first.push(seen ? seen.first() : null);
      option.call.push(seen ? seen.call() : null);
      option.calls.push(seen ? seen.calls() : 0);
    }
  }
  const rec = {
    game: gameSeed, gameType, search: current.number, side: current.side, us: round.us, turn: current.turn, half: current.half,
    kind: current.kind, pending: current.pending, nCand: current.nCand, base, S, u0,
    meta: options.map((o) => (o.plan ? { kind: o.plan.intent.kind, action: o.plan.action, rolls: o.plan.rolls.map((r) => `${r.kind}:${r.target}`), tier: o.plan.tier } : null)),
    options: options.map((o) => ({ index: o.index, ms: Math.round(o.ms), scores: o.scores, luck: o.luck, first: o.first, call: o.call, calls: o.calls })),
    ms: Math.round(performance.now() - t0),
  };
  appendFileSync(file, JSON.stringify(rec) + "\n");
}

function measured(side: number, stats: { searches: number; sampled: number; coachMs: number }) {
  const memos = new WeakMap<GameFork, ReturnType<typeof createPlayoutMemo>>();
  const current: Current = { side, kind: "", pending: null, turn: null, half: null, nCand: 0, fresh: false, number: 0 };
  const playouts: Playouts = async (round) => {
    if (current.fresh) {
      current.fresh = false;
      current.number = searchNo++;
      stats.searches++;
      if ((current.number + gameSeed) % rate === 0) {
        stats.sampled++;
        await evaluateSearch(round, current);
        if (stopAfter > 0 && ++sampledTotal >= stopAfter) process.exit(0);
      }
    }
    let memo = memos.get(round.root);
    if (!memo) memos.set(round.root, (memo = createPlayoutMemo()));
    const rows: number[][] = [];
    for (const seed of round.seeds) {
      const row: number[] = [];
      for (const [k, index] of round.indices.entries())
        row.push(await scorePlayout({ root: round.root, us: round.us, index, seed, w: DEFAULT_WEIGHTS, openingPlan: round.plans?.[k], evaluation: undefined, memo, deadlineAt: undefined, handOver: handOverScore }));
      rows.push(row);
    }
    return rows;
  };
  const hard = createSearchCoach({ name: "hard", budget: { samples: budget, options: 4, cutAtHandOver: true }, playouts });
  return {
    name: "hard",
    async choose(ctx: any) {
      const state = ctx.game.ctx.gameService.getState();
      Object.assign(current, { kind: ctx.point.pending ? "answer" : "declare", pending: ctx.point.pending?.type ?? null, turn: state.turn?.turnNumber ?? null, half: state.half ?? null, nCand: ctx.point.candidates.length, fresh: true });
      const t = performance.now();
      const choice = await hard.choose(ctx);
      stats.coachMs += performance.now() - t;
      current.fresh = false;
      return choice;
    },
  };
}

const n = ROSTERS.length;
const a = ROSTERS[(gameSeed * 7) % n]!;
let b = ROSTERS[(gameSeed * 13 + 5) % n]!;
if (b === a) b = ROSTERS[(gameSeed * 13 + 6) % n]!;
const stats = [{ searches: 0, sampled: 0, coachMs: 0 }, { searches: 0, sampled: 0, coachMs: 0 }];
const start = performance.now();
const rec = await runMatch({ seed: gameSeed, rosters: [a, b], coaches: [measured(0, stats[0]!), measured(1, stats[1]!)], gameType: gameType as any });
const summary = { summary: true, game: gameSeed, gameType, rosters: [a, b], steps: rec.steps.length, wallMs: Math.round(performance.now() - start), stats, warns };
appendFileSync(`${outDir}/games.jsonl`, JSON.stringify(summary) + "\n");
process.stderr.write(`${gameType} ${gameSeed} ${a}-${b} steps=${rec.steps.length} wall=${Math.round(summary.wallMs / 1000)}s searches=${stats[0]!.searches}/${stats[1]!.searches} sampled=${stats[0]!.sampled + stats[1]!.sampled} warns=${warns}\n`);
