// wild.ts: does Hard miss really good plays because they are not on its list? Surprise plays, filtered by its own score, judged on fresh dice to half time. Scratch study, not for main
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { type GameFork, HeadlessGame } from "../../src/headless/HeadlessGame";
import { carriedBy, readBoard, toGoal } from "../../src/simulation/ai/board";
import { context } from "../../src/simulation/ai/activationContext";
import { type Activation, planIdentity } from "../../src/simulation/ai/activations";
import { driveOverScore, handOverScore } from "../../src/simulation/ai/evaluate";
import { availableActions, createPlannerCoach, declarationIndex, plannerWeights } from "../../src/simulation/ai/planner";
import { createPlayoutMemo } from "../../src/simulation/ai/playoutMemo";
import { BUDGETS, createSearchCoach, hardCut, sampleSeed, scorePlayout, shortlist, withoutDeadline } from "../../src/simulation/ai/search";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createCoachRng } from "../../src/simulation/rng";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GAME_TYPES } from "../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../src/game/variants/gameTypeRules";
import { playStudyGame } from "../coach/catalogue-study/play";
import { labInventory } from "../coach/policy-lab/teams";
import { runSeeds } from "../coach/seed-runner";

const { values } = parseArgs({ options: { games: { type: "string", default: "8" }, seed: { type: "string", default: "8600000" }, workers: { type: "string", default: "8" }, tries: { type: "string", default: "48" }, rate: { type: "string", default: "0.06" }, moves: { type: "string", default: "40" }, minutes: { type: "string", default: "90" }, until: { type: "string", default: "0" }, worker: { type: "boolean", default: false }, out: { type: "string", default: "sim-results/wild/a.json" } } });
const TRIES = Number(values.tries), RATE = Number(values.rate), MOVES = Number(values.moves), LIST = 10, say = console.log.bind(console);
if (values.worker) console.log = console.info = console.debug = console.warn = () => undefined;
const stateOf = (g: HeadlessGame) => g.ctx.gameService.getState(), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
interface Play { kind: string; index: number; activation?: Activation | undefined; s: number[] }

function surprises(x: any, w: any, listed: Play[], rng: any): Play[] {
  const board = readBoard(x.game, x.point.teamId), available = availableActions(x.point.candidates), c = context({ board, w, available }), seen = new Set(listed.map((p) => planIdentity(p.activation!))), out: Play[] = [];
  const add = (kind: string, activation: Activation) => { const id = planIdentity(activation); if (seen.has(id)) return; seen.add(id); const index = declarationIndex(x.point.candidates, activation); if (index >= 0) out.push({ kind, index, activation, s: [] }); };
  for (const o of shortlist(x, w, 40).slice(LIST)) add("deep", o.activation);
  const movers = board.ours.filter((p) => available.get(p.id)?.has("move")).map((p) => ({ p, held: carriedBy(board, p) !== undefined })).map(({ p, held }) => ({ p, held, routes: [...(held ? c.routes(p) : c.moveRoutes(p)).values()].filter((r) => r.path.length > 0 && r.chance >= 0.5) })).filter((m) => m.routes.length > 0);
  for (let i = 0; i < MOVES && movers.length > 0; i++) { const { p, held, routes } = rng.pick(movers), route: any = rng.pick(routes); add("move", { player: p, action: "move", intent: held ? { kind: toGoal(board, route.to) === 0 ? "score" : "carrier", route } : { kind: "reposition", role: "chase", route }, tier: "risky", value: 0, rolls: route.rolls } as Activation); }
  const known = new Set(listed.concat(out).map((p) => p.index)), rest = x.point.candidates.map((k: any, index: number) => ({ k, index })).filter(({ k, index }: any) => k.commands[0].type === "declare-action" && !known.has(index));
  for (let i = 0; i < 10 && rest.length > 0; i++) out.push({ kind: "declare", index: rest.splice(rng.int(rest.length), 1)[0].index, s: [] });
  const end = x.point.candidates.findIndex((k: any) => k.kind === "end-turn"); if (end >= 0) out.push({ kind: "end", index: end, s: [] });
  return out;
}

async function playOn(root: GameFork, us: string, play: Play, seed: number): Promise<[number, number]> {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true, neverYields: true } as any);
  game.ctx.rng.restoreState({ ...game.ctx.rng.captureState(), currentSeed: seed });
  const startScore: any = { ...stateOf(game).score }, half2 = stateOf(game).turn.isHalf2, policy = createPlannerCoach({}), rng = createCoachRng(sampleSeed(seed, 7));
  const opener = (await enumerateDecision(game, null)).candidates[play.index]; if (opener) await game.execute(opener.commands[0] as any); if (play.activation) policy.remember(game, play.activation);
  const scored = (who: (t: string) => boolean) => Object.entries(stateOf(game).score).some(([t, n]) => who(t) && n !== (startScore[t] ?? 0));
  let kick: string | null = null, claim = NaN;
  for (let i = 0; i < 8000; i++) {
    const s = stateOf(game);
    if (Number.isNaN(claim)) { if (scored(() => true) || s.phase !== GamePhase.PLAY) claim = driveOverScore(readBoard(game, us), scored((t) => t === us) ? "them" : scored((t) => t !== us) ? "us" : null) ?? NaN; else if (s.activeTeamId !== us) claim = handOverScore(readBoard(game, us)) ?? NaN; }
    if (s.turn.isHalf2 !== half2 || s.phase === GamePhase.HALFTIME || s.phase === GamePhase.GAME_OVER) return [claim, readBoard(game, us).lead];
    if (s.subPhase === SubPhase.SETUP_KICKING) kick = s.activeTeamId;
    const point = await enumerateDecision(game, s.phase === GamePhase.PLAY ? null : kick); if (point.candidates.length === 0) return [claim, NaN];
    const { index, openPath } = await policy.choose({ game, get snapshot() { return game.snapshot(); }, point, rng } as any), c = point.candidates[index] ?? point.candidates[0]!, [one] = c.commands;
    for (const command of openPath && one.type === "move" ? [{ ...one, path: openPath }] : c.commands) { const r = await game.execute(command as any); if (command.type === "kick-ball") kick = point.teamId; if (!r.ok) return [claim, NaN]; }
  }
  return [claim, NaN];
}

const labs = new Map<string, any>();
async function play(seed: number) {
  if (Number(values.until) && Date.now() > Number(values.until)) return { seed, skipped: true, rows: [] };
  const gameType = GAME_TYPES[seed % GAME_TYPES.length]!, unit = Math.floor(seed / GAME_TYPES.length); let variants = labs.get(gameType); if (!variants) labs.set(gameType, (variants = labInventory(gameType)));
  const rng = createCoachRng(seed), a = rng.pick(variants) as any, b = rng.pick(variants) as any, { venues } = gameTypeRules(gameType), rows: any[] = [], started = Date.now(); let spent = 0;
  const coach = (): any => {
    const hard = createSearchCoach({ budget: { ...withoutDeadline(BUDGETS.hard), samples: 4 } });
    return { ...hard, async choose(x: any) {
      if (x.point.phase === GamePhase.PLAY && !x.point.pending && !stateOf(x.game).activePlayer && rng.next() < RATE) {
        const t = performance.now(), us = x.point.teamId, w = plannerWeights(x), root: GameFork = { save: x.game.matchSave(), since: [] } as any, memo = createPlayoutMemo(), cut = hardCut(true), dice = sampleSeed(seed, 5000 + rows.length);
        const listed: Play[] = shortlist(x, w, LIST).map((o) => ({ kind: "list", index: o.index, activation: o.activation, s: [] }));
        if (listed.length > 0) {
          const wild = surprises(x, w, listed, rng), to = async (plays: Play[], n: number) => { for (const p of plays) while (p.s.length < n) p.s.push(await scorePlayout({ root, us, index: p.index, openingPlan: p.activation, seed: sampleSeed(dice, p.s.length), memo, cut })); };
          const best = (plays: Play[], n: number, keep: number) => [...plays].sort((p, q) => mean(q.s.slice(0, n)) - mean(p.s.slice(0, n))).slice(0, keep);
          const narrow = async (plays: Play[], first: Play) => { await to(plays, 4); let left = best(plays, 4, 12); if (!left.includes(first)) left.push(first); await to(left, 12); left = best(left, 12, 4); if (!left.includes(first)) left.push(first); await to(left, 28); return best(left, 28, 1)[0]!; };
          await to(listed, 8); const top = best(listed, 8, 1)[0]!, H = mean(top.s.slice(0, 8)) > mean(listed[0]!.s.slice(0, 8)) ? top : listed[0]!;
          const C = await narrow(listed, H), W = await narrow([...listed, ...wild], H), picks = [listed[0]!, H, C, W], unique = [...new Set(picks)], judged = new Map<Play, [number, number][]>();
          if (new Set([H, C, W]).size > 1) for (const p of unique) { const l: [number, number][] = []; for (let j = 0; j < TRIES; j++) l.push(await playOn(root, us, p, sampleSeed(dice ^ 0x5bd1e995, 1000 + j))); judged.set(p, l); }
          const at = (p: Play) => unique.indexOf(p); spent += performance.now() - t;
          rows.push({ turn: stateOf(x.game).turn.turnNumber, half2: stateOf(x.game).turn.isHalf2, listed: listed.length, wild: wild.length, pick: picks.map(at), kinds: unique.map((p) => p.kind), what: unique.map((p) => (p.activation ? `${p.activation.action}/${p.activation.intent.kind}` : "none")), chance: unique.map((p) => { const r = (p.activation?.intent as any)?.route; return r ? +r.chance.toFixed(2) : 1; }), claim: unique.map((p) => (judged.get(p) ?? []).map((v) => +v[0].toFixed(3))), truth: unique.map((p) => (judged.get(p) ?? []).map((v) => v[1])) });
        }
      }
      return hard.choose(x);
    } };
  };
  const job = { id: `w${seed}`, seed, templates: [a.id, b.id], coaches: ["hard", "hard"], variantIds: [a.id, b.id], inducements: true, format: { gameType, venue: venues[unit % venues.length] ?? venues[0] } };
  await playStudyGame(job as any, "zz", { teams: [structuredClone(a.team), structuredClone(b.team)], coaches: [coach(), coach()], trace: false });
  return { seed, gameType, rows, seconds: Math.round((Date.now() - started) / 1000), wildSeconds: Math.round(spent / 1000) };
}

const until = Number(values.until) || Date.now() + Number(values.minutes) * 60_000;
await runSeeds({
  entry: fileURLToPath(import.meta.url), args: values.worker ? process.argv.slice(2) : [...process.argv.slice(2), "--until", String(until)], label: "wild", out: values.out!, first: Number(values.seed), games: Number(values.games), workers: Number(values.workers), worker: values.worker!,
  settings: { tries: TRIES, rate: RATE, moves: MOVES }, play, merge: (files) => JSON.stringify({ games: files.map((f) => JSON.parse(readFileSync(f, "utf8"))) }) + "\n",
});
if (!values.worker) { const d = JSON.parse(readFileSync(values.out!, "utf8")), n = d.games.reduce((s: number, g: any) => s + g.rows.length, 0); say(`games ${d.games.filter((g: any) => !g.skipped).length} positions ${n} seconds a position ${(d.games.reduce((s: number, g: any) => s + (g.wildSeconds ?? 0), 0) / Math.max(1, n)).toFixed(1)}`); }
