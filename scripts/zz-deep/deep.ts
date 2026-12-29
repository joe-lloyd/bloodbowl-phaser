// deep.ts: at one of our turns in a Hard game, play each option to the end of the turn, then let the planner and Hard each play both sides on to half time from the very same board. Scratch study, not for main
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type Board, canCarry, carrierOf, distance, key, readBoard, standing, toGoal } from "../../src/simulation/ai/board";
import { driveOverScore, features, FEATURES, handOverScore } from "../../src/simulation/ai/evaluate";
import { nextTurnReach } from "../../src/simulation/ai/latePlans";
import { createPlannerCoach, noteFor } from "../../src/simulation/ai/planner";
import { BUDGETS, createSearchCoach, sampleSeed, shortlist, withoutDeadline } from "../../src/simulation/ai/search";
import { DEFAULT_WEIGHTS, GAME_TYPE_WEIGHTS } from "../../src/simulation/ai/weights";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createCoachRng } from "../../src/simulation/rng";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { gameTypeRules } from "../../src/game/variants/gameTypeRules";
import { playStudyGame } from "../coach/catalogue-study/play";
import { labInventory } from "../coach/policy-lab/teams";
import { runSeeds } from "../coach/seed-runner";

const { values } = parseArgs({ options: { games: { type: "string", default: "8" }, seed: { type: "string", default: "9100000" }, workers: { type: "string", default: "8" }, options: { type: "string", default: "8" }, tries: { type: "string", default: "12" }, later: { type: "string", default: "4" }, width: { type: "string", default: "10" }, rate: { type: "string", default: "0.1" }, minutes: { type: "string", default: "100" }, until: { type: "string", default: "0" }, worker: { type: "boolean", default: false }, out: { type: "string", default: "sim-results/deep/a.json" } } });
const TRIES = Number(values.tries), RATE = Number(values.rate), OPTIONS = Number(values.options), LATER = Number(values.later), WIDTH = Number(values.width);
const TYPES = ["sevens", "street-bowl", "gutter-bowl", "beach-bowl"] as const;
const say = console.log.bind(console);
if (values.worker) console.log = console.info = console.debug = console.warn = () => undefined;
const stateOf = (g: HeadlessGame) => g.ctx.gameService.getState();
const hardOf = (samples: number, options = 10) => createSearchCoach({ budget: { ...withoutDeadline(BUDGETS.hard), samples, options } });
const late = () => Number(values.until) > 0 && Date.now() > Number(values.until);

export const FACTS = ["deep", "deepFree", "deepExtra", "deepPass", "loneDeep", "theirsDeep", "theirsDeepFree", "looseDeep", "oursBack"] as const;
function facts(board: Board): number[] {
  const two = (n: number) => Math.min(2, n), marks = (p: any) => board.marks.getUint8(key(p.gridPosition));
  const mine = carrierOf(board), ball = board.balls[0] as any, theirs = ball?.kind === "held" || ball?.carrier ? (ball.carrier.teamId === board.us ? undefined : ball.carrier) : undefined;
  const ready = board.ours.filter((p) => standing(p) && canCarry(p) && p.id !== mine?.id && toGoal(board, p.gridPosition) <= nextTurnReach(p));
  const free = ready.filter((p) => marks(p) === 0);
  const near = mine ? Number(toGoal(board, mine.gridPosition) <= nextTurnReach(mine)) : 0;
  const danger = theirs ? board.theirs.filter((p) => standing(p) && canCarry(p) && p.id !== theirs.id && toGoal(board, p.gridPosition, p.teamId) <= nextTurnReach(p)) : [];
  const m = mine ? 1 : 0;
  return [m * two(ready.length), m * two(free.length), m * (1 - near) * two(free.length), mine ? two(free.filter((p) => distance(p.gridPosition, mine.gridPosition) <= 10).length) : 0, m * Number(free.length > 0), two(danger.length), two(danger.filter((p) => !board.ours.some((q) => standing(q) && distance(p.gridPosition, q.gridPosition) === 1)).length), ball?.kind === "loose" ? two(ready.length) : 0, mine ? board.ours.filter((p) => standing(p) && toGoal(board, p.gridPosition) > toGoal(board, mine.gridPosition)).length : 0];
}

interface Line { save: any; us: string; option: { index: number; activation: any }; open: number; dice: number; later: "planner" | "hard" }
async function line({ save, us, option, open, dice, later }: Line) {
  const game = new HeadlessGame({ matchSave: save, lazySnapshots: true, neverYields: true } as any);
  const seed = (n: number) => game.ctx.rng.restoreState({ ...game.ctx.rng.captureState(), currentSeed: n });
  seed(open);
  const half2 = stateOf(game).turn.isHalf2; let start = { ...stateOf(game).score };
  let policy: Record<string, any> = {}, rng = createCoachRng(sampleSeed(open, option.index)), kick: string | null = null;
  const both = (make: () => any) => { policy = { us: make(), them: make() }; };
  const planner = createPlannerCoach({}); policy = { us: planner, them: planner };
  const opener = (await enumerateDecision(game, null)).candidates[option.index];
  if (opener) await game.execute(opener.commands[0] as any);
  planner.remember(game, option.activation);
  const over = () => { const s = stateOf(game); return s.turn.isHalf2 !== half2 || s.phase === GamePhase.HALFTIME || s.phase === GamePhase.GAME_OVER; };
  const step = async () => {
    const s = stateOf(game);
    if (s.subPhase === SubPhase.SETUP_KICKING) kick = s.activeTeamId;
    const point = await enumerateDecision(game, s.phase === GamePhase.PLAY ? null : kick);
    if (point.candidates.length === 0) return false;
    const { index, openPath } = await policy[point.teamId === us ? "us" : "them"].choose({ game, get snapshot() { return game.snapshot(); }, point, rng } as any);
    const c = point.candidates[index] ?? point.candidates[0]!; const [one] = c.commands;
    const commands = openPath && one.type === "move" ? [{ ...one, path: openPath }] : c.commands;
    for (const command of commands) { const r = await game.execute(command as any); if (command.type === "kick-ball") kick = point.teamId; if (!r.ok) return false; }
    return true;
  };
  const changed = (who: (t: string) => boolean) => Object.entries(stateOf(game).score).some(([t, n]) => who(t) && n !== (start[t] ?? 0));
  const worth = () => { const board = readBoard(game, us); if (!changed(() => true) && stateOf(game).phase === GamePhase.PLAY) return handOverScore(board) ?? NaN; return driveOverScore(board, changed((t) => t === us) ? "them" : changed((t) => t !== us) ? "us" : null) ?? NaN; };
  const ended = () => changed(() => true) || stateOf(game).phase !== GamePhase.PLAY;
  for (let i = 0; i < 300 && !ended() && stateOf(game).activeTeamId === us; i++) if (!(await step())) return null;
  const board = readBoard(game, us), kind = ended() ? 1 : 0, cut = worth(), f = FEATURES.map((n) => +features(board)[n].toFixed(4)), x = facts(board);
  let next = kind ? cut : NaN, ours = false; const t = performance.now();
  seed(dice); rng = createCoachRng(sampleSeed(dice, 7)); both(later === "hard" ? () => hardOf(LATER, WIDTH) : () => createPlannerCoach({}));
  for (let i = 0; i < 8000 && !over(); i++) {
    if (Number.isNaN(next)) { const mine = stateOf(game).activeTeamId === us; if (ended() || (ours && !mine)) next = worth(); ours = mine; }
    if (!(await step())) return null;
  }
  if (Number.isNaN(next)) next = worth();
  return { kind, cut, f, x, next, lead: readBoard(game, us).lead, ms: performance.now() - t };
}

const labs = new Map<string, any>();
async function play(seed: number) {
  if (late()) return { seed, skipped: true, rows: [] };
  const gameType = TYPES[seed % TYPES.length]!, unit = Math.floor(seed / TYPES.length);
  let variants = labs.get(gameType); if (!variants) labs.set(gameType, (variants = labInventory(gameType)));
  const pick = createCoachRng(seed), a = pick.pick(variants) as any, b = pick.pick(variants) as any, { venues } = gameTypeRules(gameType);
  const weights = { ...DEFAULT_WEIGHTS, ...(GAME_TYPE_WEIGHTS as any)[gameType] }, rows: any[] = [], started = Date.now(); let bad = 0;
  const coach = (): any => {
    const hard = hardOf(4);
    return { ...hard, async choose(x: any) {
      const s = stateOf(x.game), { point } = x;
      if (point.phase === GamePhase.PLAY && !point.pending && !s.activePlayer && s.activeTeamId === point.teamId && !late() && pick.next() < RATE) {
        const us = point.teamId, options = shortlist({ game: x.game, point }, weights, OPTIONS), save = x.game.matchSave(), dice = seed * 131 + rows.length, base = readBoard(x.game, us), plays: any[] = [];
        if (options.length > 1) {
          for (const option of options) {
            const p: any = { note: noteFor(option.activation).slice(0, 80), kind: [], cut: [], f: [], x: [], nextP: [], nextH: [], leadP: [], leadH: [], msP: 0, msH: 0 };
            for (let j = 0; j < TRIES; j++) {
              const args = { save, us, option, open: sampleSeed(dice, j), dice: sampleSeed(dice, 5000 + j) };
              const P = await line({ ...args, later: "planner" }), H = await line({ ...args, later: "hard" });
              if (!P || !H || P.cut !== H.cut) { bad++; p.kind.push(-1); for (const k of ["cut", "nextP", "nextH", "leadP", "leadH"]) p[k].push(null); p.f.push([]); p.x.push([]); continue; }
              p.kind.push(P.kind); p.cut.push(+P.cut.toFixed(4)); p.f.push(P.f); p.x.push(P.x); p.nextP.push(+P.next.toFixed(4)); p.nextH.push(+H.next.toFixed(4)); p.leadP.push(P.lead); p.leadH.push(H.lead); p.msP += P.ms; p.msH += H.ms;
            }
            plays.push(p);
          }
          rows.push({ turn: s.turn.turnNumber, half2: base.half2, left: base.turnsLeft, lead: base.lead, plays });
        }
      }
      return hard.choose(x);
    } };
  };
  const job = { id: `d${seed}`, seed, templates: [a.id, b.id], coaches: ["hard", "hard"], variantIds: [a.id, b.id], inducements: true, format: { gameType, venue: venues[unit % venues.length] ?? venues[0] } };
  await playStudyGame(job as any, "zz", { teams: [structuredClone(a.team), structuredClone(b.team)], coaches: [coach(), coach()], trace: false });
  return { seed, gameType, teams: [a.id, b.id], rows, bad, seconds: Math.round((Date.now() - started) / 1000) };
}

const until = Number(values.until) || Date.now() + Number(values.minutes) * 60_000;
await runSeeds({
  entry: fileURLToPath(import.meta.url), args: values.worker ? process.argv.slice(2) : [...process.argv.slice(2), "--until", String(until)], label: "deep", out: values.out!, first: Number(values.seed), games: Number(values.games), workers: Number(values.workers), worker: values.worker!,
  settings: { study: "deep", options: OPTIONS, tries: TRIES, rate: RATE, later: LATER, width: WIDTH }, play,
  merge: (files) => JSON.stringify({ features: FEATURES, facts: FACTS, games: files.map((f) => JSON.parse(readFileSync(f, "utf8"))) }) + "\n",
});
if (!values.worker) {
  const d = JSON.parse(readFileSync(values.out!, "utf8")), rows = d.games.flatMap((g: any) => g.rows), plays = rows.flatMap((r: any) => r.plays);
  const lines = plays.length * TRIES, sum = (k: string) => plays.reduce((s: number, p: any) => s + p[k], 0);
  say(`games ${d.games.filter((g: any) => !g.skipped).length} positions ${rows.length} lines ${lines} bad ${d.games.reduce((s: number, g: any) => s + (g.bad ?? 0), 0)} ms a line planner ${(sum("msP") / lines).toFixed(0)} hard ${(sum("msH") / lines).toFixed(0)}`);
}
