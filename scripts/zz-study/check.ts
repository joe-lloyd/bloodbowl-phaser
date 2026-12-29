// check.ts: does the built coach pick and carry out surprise plays as the study did? Its pick against Legend's on fresh dice, through its own memory and steps
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { readBoard } from "../../src/simulation/ai/board";
import { driveOverScore, handOverScore } from "../../src/simulation/ai/evaluate";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { BUDGETS, createSearchCoach, sampleSeed, withoutDeadline } from "../../src/simulation/ai/search";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createCoachRng } from "../../src/simulation/rng";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GAME_TYPES } from "../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../src/game/variants/gameTypeRules";
import { playStudyGame } from "../coach/catalogue-study/play";
import { labInventory } from "../coach/policy-lab/teams";
import { runSeeds } from "../coach/seed-runner";
const { values } = parseArgs({ options: { games: { type: "string", default: "8" }, seed: { type: "string", default: "8800000" }, workers: { type: "string", default: "8" }, tries: { type: "string", default: "48" }, rate: { type: "string", default: "0.1" }, minutes: { type: "string", default: "25" }, until: { type: "string", default: "0" }, worker: { type: "boolean", default: false }, out: { type: "string", default: "sim-results/check/a.json" } } });
const TRIES = Number(values.tries), RATE = Number(values.rate), say = console.log.bind(console); if (values.worker) console.log = console.info = console.debug = console.warn = () => undefined;
const stateOf = (g: HeadlessGame) => g.ctx.gameService.getState(), legend = withoutDeadline(BUDGETS.legend);
async function playOn(save: any, us: string, index: number, coach: any, carry: any, seed: number): Promise<[number, number]> {
  const game = new HeadlessGame({ matchSave: save, lazySnapshots: true, neverYields: true } as any); game.ctx.rng.restoreState({ ...game.ctx.rng.captureState(), currentSeed: seed });
  const startScore: any = { ...stateOf(game).score }, half2 = stateOf(game).turn.isHalf2, planner = createPlannerCoach({}), rng = createCoachRng(sampleSeed(seed, 7));
  const opener = (await enumerateDecision(game, null)).candidates[index]; if (opener) await game.execute(opener.commands[0] as any); carry(game);
  const scored = (who: (t: string) => boolean) => Object.entries(stateOf(game).score).some(([t, n]) => who(t) && n !== (startScore[t] ?? 0)); let kick: string | null = null, claim = NaN, own = true;
  for (let i = 0; i < 8000; i++) {
    const s = stateOf(game);
    if (Number.isNaN(claim)) { if (scored(() => true) || s.phase !== GamePhase.PLAY) claim = driveOverScore(readBoard(game, us), scored((t) => t === us) ? "them" : scored((t) => t !== us) ? "us" : null) ?? NaN; else if (s.activeTeamId !== us) claim = handOverScore(readBoard(game, us)) ?? NaN; }
    if (s.turn.isHalf2 !== half2 || s.phase === GamePhase.HALFTIME || s.phase === GamePhase.GAME_OVER) return [claim, readBoard(game, us).lead];
    if (s.subPhase === SubPhase.SETUP_KICKING) kick = s.activeTeamId;
    const point = await enumerateDecision(game, s.phase === GamePhase.PLAY ? null : kick); if (point.candidates.length === 0) return [claim, NaN];
    own &&= point.pending !== null && point.pending !== undefined ? true : s.activePlayer !== null && s.activeTeamId === us;
    const policy = own && !point.pending && point.teamId === us ? coach : planner, { index: at, openPath } = await policy.choose({ game, get snapshot() { return game.snapshot(); }, point, rng } as any), c = point.candidates[at] ?? point.candidates[0]!, [one] = c.commands;
    for (const command of openPath && one.type === "move" ? [{ ...one, path: openPath }] : c.commands) { const r = await game.execute(command as any); if (command.type === "kick-ball") kick = point.teamId; if (!r.ok) return [claim, NaN]; }
  }
  return [claim, NaN];
}
const labs = new Map<string, any>();
async function play(seed: number) {
  if (Number(values.until) && Date.now() > Number(values.until)) return { seed, skipped: true, rows: [], steps: [] };
  const gameType = GAME_TYPES[seed % GAME_TYPES.length]!, unit = Math.floor(seed / GAME_TYPES.length); let variants = labs.get(gameType); if (!variants) labs.set(gameType, (variants = labInventory(gameType)));
  const rng = createCoachRng(seed), a = rng.pick(variants) as any, b = rng.pick(variants) as any, { venues } = gameTypeRules(gameType), rows: any[] = [], steps: any[] = [];
  const coach = (): any => {
    const S = createSearchCoach({ budget: { ...legend, surprises: true } as any }), L = createSearchCoach({ budget: { ...legend, surprises: false } as any }); let open: any = null;
    return { ...S, async choose(x: any) {
      const s = stateOf(x.game), fresh = x.point.phase === GamePhase.PLAY && !x.point.pending && !s.activePlayer;
      if (fresh && open) { const p = readBoard(x.game, open.us).everyone?.find?.((q: any) => q.id === open.player) as any; if (p && s.turn.turnNumber === open.turn) steps.push([open.surprise, p.gridPosition?.x === open.to.x && p.gridPosition?.y === open.to.y, open.chance]); open = null; }
      const picked = await S.choose(x); if (!fresh) return picked;
      const seen: any = {}; S.carryPlan!(x.game)(seen); const us = x.point.teamId, plan = (S as any).peek?.(x.game);
      if (plan) { const r = plan.activation.intent.route; if (r) open = { us, player: plan.activation.player.id, to: r.to, chance: +r.chance.toFixed(2), turn: s.turn.turnNumber, surprise: plan.activation.value === 0 }; }
      if (rng.next() < RATE) {
        const save = x.game.matchSave(), l = await L.choose({ ...x, rng: createCoachRng(sampleSeed(seed, rows.length)) }), pl = (L as any).peek?.(x.game), same = l.index === picked.index && JSON.stringify(plan?.activation.intent.route?.to) === JSON.stringify(pl?.activation.intent.route?.to), sv: any[] = [], lv: any[] = [], cs = S.carryPlan!(x.game), cl = L.carryPlan!(x.game), dice = sampleSeed(seed, 9000 + rows.length);
        if (!same) for (let j = 0; j < TRIES; j++) { sv.push(await playOn(save, us, picked.index, S, cs, sampleSeed(dice, j))); lv.push(await playOn(save, us, l.index, L, cl, sampleSeed(dice, j))); }
        rows.push({ same, surprise: plan ? plan.activation.value === 0 : "declare", sv, lv });
      }
      return picked;
    } };
  };
  const job = { id: `c${seed}`, seed, templates: [a.id, b.id], coaches: ["hard", "hard"], variantIds: [a.id, b.id], inducements: true, format: { gameType, venue: venues[unit % venues.length] ?? venues[0] } };
  await playStudyGame(job as any, "zz", { teams: [structuredClone(a.team), structuredClone(b.team)], coaches: [coach(), coach()], trace: false }); return { seed, gameType, rows, steps };
}
const until = Number(values.until) || Date.now() + Number(values.minutes) * 60_000;
await runSeeds({ entry: fileURLToPath(import.meta.url), args: values.worker ? process.argv.slice(2) : [...process.argv.slice(2), "--until", String(until)], label: "check", out: values.out!, first: Number(values.seed), games: Number(values.games), workers: Number(values.workers), worker: values.worker!, settings: { tries: TRIES, rate: RATE }, play, merge: (files) => JSON.stringify({ games: files.map((f) => JSON.parse(readFileSync(f, "utf8"))) }) + "\n" });
if (!values.worker) {
  const games = JSON.parse(readFileSync(values.out!, "utf8")).games, rows = games.flatMap((g: any) => g.rows), steps = games.flatMap((g: any) => g.steps), mean = (v: number[]) => v.reduce((p, q) => p + q, 0) / Math.max(1, v.length);
  const gap = (r: any, k: number) => (r.same ? 0 : mean(r.sv.map((v: any, j: number) => (v[k] ?? 0) - (r.lv[j][k] ?? 0)))), line = (n: string, rs: any[], k: number, by = 1) => { const v = rs.map((r) => gap(r, k)), m = mean(v); return `${n} ${(by * m).toFixed(3)} +- ${((by * 1.96 * Math.sqrt(mean(v.map((q) => (q - m) ** 2)))) / Math.sqrt(Math.max(1, v.length))).toFixed(3)}`; };
  say(`${rows.length} positions, picks differ in ${rows.filter((r: any) => !r.same).length}`); say(line("a team a game, Hard's score", rows, 0, 58)); say(line("a team a game, to half time", rows, 1, 58));
  for (const kind of [true, false, "declare"]) { const rs = rows.filter((r: any) => !r.same && r.surprise === kind); say(`${kind === true ? "surprise move" : kind === false ? "listed play" : "surprise declaration"}: ${rs.length}, ${line("score", rs, 0)}, ${line("half time", rs, 1)}`); }
  for (const kind of [true, false]) { const rs = steps.filter((v: any) => v[0] === kind); say(`${kind ? "surprise" : "listed"} moves: ${rs.length}, reached the square ${(100 * mean(rs.map((v: any) => +v[1]))).toFixed(0)}%, promised ${(100 * mean(rs.map((v: any) => v[2]))).toFixed(0)}%`); }
}
