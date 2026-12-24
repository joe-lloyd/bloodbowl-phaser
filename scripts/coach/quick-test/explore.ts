import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import { GAME_TYPES } from "../../../src/game/variants/gameTypes";
import type { GameFork, HeadlessGame } from "../../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../../src/headless/protocol";
import { planIdentity } from "../../../src/simulation/ai/activations";
import { readBoard } from "../../../src/simulation/ai/board";
import { driveOverScore, handOverScore } from "../../../src/simulation/ai/evaluate";
import { createPlannerCoach, type RetainedPlan } from "../../../src/simulation/ai/planner";
import { createTurnMemo, type PlayoutMemo } from "../../../src/simulation/ai/playoutMemo";
import { BUDGETS, createSearchCoach, playStep, replay, sampleSeed, type Tuning } from "../../../src/simulation/ai/search";
import type { Coach, CoachContext } from "../../../src/simulation/coach";
import { createCoachRng } from "../../../src/simulation/rng";
import { GamePhase } from "../../../src/types/GameState";
import { playStudyGame } from "../catalogue-study/play";
import { labInventory } from "../policy-lab/teams";
import { luckLead } from "../policy-study/netOfLuck";
import { pairLegs } from "../policy-study/schedule";
import { runSeeds, SEED_OPTIONS, seedCommand } from "../seed-runner";
import { setOf } from "./sets";

const { values } = parseArgs({ options: { ...SEED_OPTIONS, out: { type: "string", default: "sim-results/quick/explore.json" }, sets: { type: "string", default: "same" }, kind: { type: "string", default: "planner" }, n: { type: "string", default: "32" }, turns: { type: "string", default: "4" }, every: { type: "string", default: "1" } } });
const names = values.sets.split(","); const HARD = values.kind === "hard"; const N = Number(values.n), TURNS = Number(values.turns), EVERY = Number(values.every);
const r3 = (v: number) => Math.round(v * 1e3) / 1e3;
type Player = Coach & { memory: WeakMap<HeadlessGame, RetainedPlan> };
const player = (t: Tuning): Player => HARD ? createSearchCoach({ ...t, budget: { samples: 4, options: BUDGETS.hard.options, cutAtHandOver: true } }) : createPlannerCoach(t);
const left = (game: HeadlessGame, us: string) => { const b = readBoard(game, us); return b.turnsLeft + (b.half2 ? 0 : 6); };
interface Horizon { v: number; left: number }

async function playOn(root: GameFork, us: string, action: { commands: readonly HeadlessCommand[]; plan: RetainedPlan | undefined }, seed: number, tuning: Tuning, memo: PlayoutMemo): Promise<Horizon[]> {
  const game = await replay(root);
  game.ctx.rng.restoreState({ ...game.ctx.rng.captureState(), currentSeed: seed });
  const gs = game.ctx.gameService; const start = { ...gs.getState().score };
  const them = game.ctx.teams.find((t) => t.id !== us)!.id;
  const out: Horizon[] = []; let turn = gs.getState().phase === GamePhase.PLAY ? gs.getState().activeTeamId : null;
  let played = turn !== null;
  const policy = createPlannerCoach(tuning);
  if (action.plan) policy.memory.set(game, action.plan);
  const step = { policy, rng: createCoachRng(seed), memo, trail: { from: null, dice: seed } };
  const full = (h: Horizon) => { while (out.length < TURNS) out.push(h); return out; };
  for (const c of action.commands) await game.execute(c);
  for (let i = 0; i < 400 * TURNS; i++) {
    const s = gs.getState();
    const scorer = Object.entries(s.score).find(([t, now]) => now !== (start[t] ?? 0))?.[0];
    if (scorer !== undefined || s.phase === GamePhase.GAME_OVER || (played && s.phase !== GamePhase.PLAY)) {
      const receiver = scorer === undefined ? null : scorer === us ? "them" : "us";
      return full({ v: r3(driveOverScore(readBoard(game, us), receiver) ?? NaN), left: s.phase === GamePhase.GAME_OVER ? 0 : left(game, us) });
    }
    if (s.phase === GamePhase.PLAY) {
      played = true;
      if (turn !== null && s.activeTeamId !== turn) {
        const board = readBoard(game, turn); const v = handOverScore(board) ?? NaN;
        out.push({ v: r3(turn === us ? v : -v), left: left(game, us) });
        if (out.length >= TURNS) return out;
      }
      turn = s.activeTeamId;
    }
    if (await playStep(game, step)) break;
  }
  void them;
  return full({ v: r3(handOverScore(readBoard(game, us)) ?? NaN), left: left(game, us) });
}

interface Row { set: number; side: number; kind: string; at: number; left: number; same: boolean; a: number[][]; b: number[][]; l: number[][]; m: number[][] }
interface Log { rows: Row[]; decisions: number[]; skipped: number; hands: { side: number; v: number; left: number }[]; cpu: { base: number; sets: number; play: number } }

function shadowed(self: Tuning, rival: Tuning, changed: boolean, log: Log, seed: number): Coach {
  const base = rival; const b = player(self); const rivals = [player(rival)]; const memoFor = createTurnMemo();
  let turn: string | null = null;
  return {
    name: "shadowed",
    async choose(context: CoachContext) {
      const { game, point } = context; const side = point.teamId === game.ctx.teams[0].id ? 0 : 1;
      game.keepForks();
      const s = game.ctx.gameService.getState();
      if (s.phase === GamePhase.PLAY && turn !== null && s.activeTeamId !== turn) { const v = handOverScore(readBoard(game, turn)); if (v !== null) log.hands.push({ side: turn === game.ctx.teams[0].id ? 0 : 1, v: r3(v), left: left(game, turn) }); }
      turn = s.phase === GamePhase.PLAY ? s.activeTeamId : null;
      const no = log.decisions[0]! + log.decisions[1]!; log.decisions[side]!++;
      const draw = sampleSeed(seed, no); const ask = (c: Player) => c.choose({ game, get snapshot() { return context.snapshot; }, point, rng: createCoachRng(draw) });
      const before = b.memory.get(game);
      let t = process.cpuUsage();
      const lap = (k: keyof Log["cpu"]) => { const d = process.cpuUsage(t); log.cpu[k] += (d.user + d.system) / 1e3; t = process.cpuUsage(); };
      const picked = await ask(b); lap("base");
      if (point.candidates.length < 2 || no % EVERY !== 0) return picked;
      const actionOf = (index: number, plan: RetainedPlan | undefined) => { const commands = point.candidates[index]!.commands; return { commands, plan, id: JSON.stringify(commands), plan_id: plan ? planIdentity(plan.activation) : "" }; };
      const mine = actionOf(picked.index, b.memory.get(game));
      const kind = s.phase !== GamePhase.PLAY ? String(s.phase) : point.pending ? `pending:${point.pending.type}` : s.activePlayer ? "active" : "declare";
      let root: GameFork | null | undefined; const cache = new Map<string, Horizon[][]>();
      for (const [k, rival] of rivals.entries()) {
        if (before) rival.memory.set(game, before); else rival.memory.delete(game);
        const other = await ask(rival); lap("sets");
        const theirs = actionOf(other.index, rival.memory.get(game));
        if (theirs.id === mine.id && theirs.plan_id === mine.plan_id) continue;
        root ??= s.phase === GamePhase.PLAY && (point.pending || s.activePlayer) ? game.fork() : game.isAtRest() ? { save: game.matchSave(), since: [] } : null;
        if (!root) { log.skipped++; continue; }
        const memo = memoFor(root); const seeds = Array.from({ length: N }, (_, i) => sampleSeed(draw ^ 0x5bd1e995, i));
        const run = async (a: typeof mine) => { const id = a.id + a.plan_id; let got = cache.get(id); if (!got) { got = []; for (const q of seeds) got.push(await playOn(root!, point.teamId, a, q, base, memo)); cache.set(id, got); } return got; };
        const x = await run(theirs), y = await run(mine); lap("play");
        const of = (rows: Horizon[][], f: (h: Horizon) => number) => Array.from({ length: TURNS }, (_, h) => rows.map((r) => f(r[h]!)));
        log.rows.push({ set: k, side, kind, at: no, left: left(game, point.teamId), same: theirs.id === mine.id, ...(changed ? { a: of(y, (h) => h.v), b: of(x, (h) => h.v), l: of(y, (h) => h.left), m: of(x, (h) => h.left) } : { a: of(x, (h) => h.v), b: of(y, (h) => h.v), l: of(x, (h) => h.left), m: of(y, (h) => h.left) }) });
      }
      return picked;
    },
  };
}

const { common } = seedCommand(values, import.meta.url);
const labs = new Map(GAME_TYPES.map((t) => [t, undefined as ReturnType<typeof labInventory> | undefined]));
await runSeeds({
  ...common, label: "explored", settings: { sets: values.sets, kind: values.kind, n: N, turns: TURNS, every: EVERY },
  play: async (seed) => {
    const name = names[seed % names.length]!; const slot = Math.floor(seed / names.length); const gameType = GAME_TYPES[slot % 4]!; const unit = Math.floor(slot / 4);
    const variants = labs.get(gameType) ?? labInventory(gameType); labs.set(gameType, variants); const n = variants.length;
    const job = pairLegs({ a: variants[(unit * 17) % n]!, b: variants[(unit * 17 + 5 + (unit % 11)) % n]!, pair: `u${String(unit)}`, seed: 710_000 + unit }, { smoke: false, seedBase: 0, receivingBalance: false })[unit % 4]!;
    const teamOf = (id: string) => structuredClone(variants.find((v) => v.id === id)!.team);
    const { venues } = gameTypeRules(gameType);
    const log: Log = { rows: [], decisions: [0, 0], skipped: 0, hands: [], cpu: { base: 0, sets: 0, play: 0 } };
    const A = setOf(name, gameType), B = setOf("same", gameType); const plus = shadowed(A, B, true, log, job.seed), minus = shadowed(B, A, false, log, job.seed);
    const played = await playStudyGame({ ...job, inducements: true, format: { gameType, venue: venues[unit % venues.length] ?? venues[0] } }, "zz", { teams: [teamOf(job.variantIds[0]), teamOf(job.variantIds[1])], coaches: job.candidateSide === 0 ? [plus, minus] : [minus, plus], trace: false });
    return { seed, gameType, name, unit, plus: job.candidateSide, score: played.score, luck: luckLead(played.luck, 0), rss: Math.round(process.resourceUsage().maxRSS / 1024), clean: played.completed && played.findings.length === 0, findings: played.findings.map((f) => f.key), ...log };
  },
  merge: (files) => `[${files.map((f) => readFileSync(f, "utf8")).join(",\n")}]`,
});
