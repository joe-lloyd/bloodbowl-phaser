// plans.ts: at the start of a turn in Hard games, play each whole plan forward to half time on the same dice. Scratch study, not for main
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { readBoard } from "../../src/simulation/ai/board";
import { features, FEATURES } from "../../src/simulation/ai/evaluate";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { BUDGETS, createSearchCoach, sampleSeed, withoutDeadline } from "../../src/simulation/ai/search";
import { DEFAULT_WEIGHTS, GAME_TYPE_WEIGHTS } from "../../src/simulation/ai/weights";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createCoachRng } from "../../src/simulation/rng";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GAME_TYPES } from "../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../src/game/variants/gameTypeRules";
import { playStudyGame } from "../coach/catalogue-study/play";
import { labInventory } from "../coach/policy-lab/teams";
import { runSeeds } from "../coach/seed-runner";

const { values } = parseArgs({ options: { games: { type: "string", default: "8" }, seed: { type: "string", default: "8100000" }, workers: { type: "string", default: "8" }, tries: { type: "string", default: "32" }, rate: { type: "string", default: "0.3" }, minutes: { type: "string", default: "100" }, until: { type: "string", default: "0" }, worker: { type: "boolean", default: false }, out: { type: "string", default: "sim-results/plans/a.json" } } });
const TRIES = Number(values.tries), RATE = Number(values.rate);
const say = console.log.bind(console);
if (values.worker) console.log = console.info = console.debug = console.warn = () => undefined;

type W = Record<string, number>;
const times = (b: W, m: W): W => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, b[k]! * v]));
export const PLANS: Record<string, (b: W) => W> = {
  today: () => ({}),
  hold: () => ({ holdTurns: 8, holdLead: -9 }),
  holdLong: () => ({ holdTurns: 8, holdLead: -9, holdBias: 25 }),
  cage: (b) => ({ ...times(b, { cageCorner: 3, cageKeep: 2, carrierMarked: 1.5, advance: 0.7 }), safeScore: 0.85 }),
  rush: (b) => ({ ...times(b, { advance: 1.8, carrierPace: 2, carrierMarked: 0.6, pickup: 1.3 }), safeScore: 0.5, safeMove: 0.8 }),
  bash: (b) => ({ ...times(b, { knockdown: 2, casualtyHit: 2, chase: 1.3, stopperDown: 1.5 }), sureBlock: 0.7 }),
  careful: (b) => ({ ...times(b, { turnoverBase: 2, turnoverPerPlayer: 2, ballLoss: 1.3 }), safeMove: 0.97, sureBlock: 0.9 }),
  gamble: (b) => ({ ...times(b, { turnoverBase: 0.5, turnoverPerPlayer: 0.5 }), safeMove: 0.8, sureBlock: 0.65, pickupMin: 0.25 }),
  press: (b) => times(b, { markCarrier: 2, chase: 1.6, carrierKnockdown: 1.5, cageBreak: 2, screen: 0.5 }),
  dropBack: (b) => times(b, { screen: 2.5, chase: 0.5, markCarrier: 0.6, keptBack: 3 }),
  spread: (b) => ({ ...times(b, { deep: 2, receiver: 2.5, launch: 1.5 }), flank: 3 }),
};
const NAMES = Object.keys(PLANS);
const stateOf = (g: HeadlessGame) => g.ctx.gameService.getState();

async function playOn(save: any, us: string, seed: number, ours: any): Promise<number> {
  const game = new HeadlessGame({ matchSave: save, lazySnapshots: true, neverYields: true } as any);
  game.ctx.rng.restoreState({ ...game.ctx.rng.captureState(), currentSeed: seed });
  const half2 = stateOf(game).turn.isHalf2, theirs = createPlannerCoach({}), rng = createCoachRng(sampleSeed(seed, 7));
  let kick: string | null = null;
  for (let i = 0; i < 8000; i++) {
    const s = stateOf(game);
    if (s.turn.isHalf2 !== half2 || s.phase === GamePhase.HALFTIME || s.phase === GamePhase.GAME_OVER) return readBoard(game, us).lead;
    if (s.subPhase === SubPhase.SETUP_KICKING) kick = s.activeTeamId;
    const point = await enumerateDecision(game, s.phase === GamePhase.PLAY ? null : kick);
    if (point.candidates.length === 0) return NaN;
    const policy = point.teamId === us ? ours : theirs;
    const { index, openPath } = await policy.choose({ game, get snapshot() { return game.snapshot(); }, point, rng } as any);
    const c = point.candidates[index] ?? point.candidates[0]!; const [one] = c.commands;
    const commands = openPath && one.type === "move" ? [{ ...one, path: openPath }] : c.commands;
    for (const command of commands) { const r = await game.execute(command as any); if (command.type === "kick-ball") kick = point.teamId; if (!r.ok) return NaN; }
  }
  return NaN;
}

const labs = new Map<string, any>();
async function play(seed: number) {
  if (Number(values.until) && Date.now() > Number(values.until)) return { seed, skipped: true, rows: [] };
  const gameType = GAME_TYPES[seed % GAME_TYPES.length]!, unit = Math.floor(seed / GAME_TYPES.length);
  let variants = labs.get(gameType); if (!variants) labs.set(gameType, (variants = labInventory(gameType)));
  const pick = createCoachRng(seed), a = pick.pick(variants) as any, b = pick.pick(variants) as any, { venues } = gameTypeRules(gameType);
  const base = { ...DEFAULT_WEIGHTS, ...GAME_TYPE_WEIGHTS[gameType] } as W, rows: any[] = [], started = Date.now(); let spent = 0;
  const planners = NAMES.map((n) => createPlannerCoach({ weights: { ...base, ...PLANS[n]!(base) } as any, gameTypes: {}, rosters: {} }));
  const coach = (): any => {
    const hard = createSearchCoach({ budget: { ...withoutDeadline(BUDGETS.hard), samples: 4 } }); let last = "";
    return { ...hard, async choose(x: any) {
      const s = stateOf(x.game), turn = `${s.turn.isHalf2}:${s.turn.turnNumber}:${s.turn.teamId}`;
      if (x.point.phase === GamePhase.PLAY && !x.point.pending && !s.activePlayer && s.activeTeamId === x.point.teamId && turn !== last) {
        last = turn;
        if (pick.next() < RATE) {
          const t = performance.now(), board = readBoard(x.game, x.point.teamId), f = features(board), save = x.game.matchSave(), v: number[][] = [];
          for (const ours of planners) { const line: number[] = []; for (let j = 0; j < TRIES; j++) line.push(await playOn(save, x.point.teamId, sampleSeed(seed * 131 + rows.length, j), ours)); v.push(line); }
          spent += performance.now() - t;
          rows.push({ turn: s.turn.turnNumber, left: board.turnsLeft, half2: board.half2, lead: board.lead, f: FEATURES.map((n) => +f[n].toFixed(4)), v });
        }
      }
      return hard.choose(x);
    } };
  };
  const job = { id: `p${seed}`, seed, templates: [a.id, b.id], coaches: ["hard", "hard"], variantIds: [a.id, b.id], inducements: true, format: { gameType, venue: venues[unit % venues.length] ?? venues[0] } };
  const played = (await playStudyGame(job as any, "zz", { teams: [structuredClone(a.team), structuredClone(b.team)], coaches: [coach(), coach()], trace: false })) as any;
  return { seed, gameType, teams: [a.id, b.id], score: played.score, rows, seconds: Math.round((Date.now() - started) / 1000), planSeconds: Math.round(spent / 1000) };
}

const until = Number(values.until) || Date.now() + Number(values.minutes) * 60_000;
await runSeeds({
  entry: fileURLToPath(import.meta.url), args: values.worker ? process.argv.slice(2) : [...process.argv.slice(2), "--until", String(until)], label: "plan", out: values.out!, first: Number(values.seed), games: Number(values.games), workers: Number(values.workers), worker: values.worker!,
  settings: { tries: TRIES, rate: RATE, plans: NAMES.join(",") }, play,
  merge: (files) => JSON.stringify({ names: NAMES, features: FEATURES, games: files.map((f) => JSON.parse(readFileSync(f, "utf8"))) }) + "\n",
});
if (!values.worker) { const d = JSON.parse(readFileSync(values.out!, "utf8")); const n = d.games.reduce((s: number, g: any) => s + g.rows.length, 0); say(`games ${d.games.filter((g: any) => !g.skipped).length} positions ${n} seconds a position ${(d.games.reduce((s: number, g: any) => s + (g.planSeconds ?? 0), 0) / Math.max(1, n)).toFixed(1)}`); }
