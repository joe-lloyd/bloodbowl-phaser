// truth.ts <out dir> <first seed> <count> <every> <samples> <plays> <weights json>: play each option of a position on to half time
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deathbowlComputerTeams } from "../../src/game/deathbowl/computerTeams";
import { DEATHBOWL_FORMAT, keepMatchFormat } from "../../src/game/variants/activeMatch";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type Board, ballFocuses, carrierOf, firstBall, readBoard, toGoal } from "../../src/simulation/ai/board";
import { ballFight, BALL_FIGHT_FEATURES } from "../../src/simulation/ai/ballFight";
import { evaluate, features, FEATURES, handOverScore } from "../../src/simulation/ai/evaluate";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { SCRUM_FEATURES, scrum } from "../../src/simulation/ai/scrum";
import { createSearchCoach, sampleSeed, shortlist } from "../../src/simulation/ai/search";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import { enumerateDecision } from "../../src/simulation/candidates";
import { rostersFor } from "../../src/simulation/commands/fourSeat";
import { runFourSeatMatch } from "../../src/simulation/fourSeat";
import { createCoachRng } from "../../src/simulation/rng";
import { GamePhase } from "../../src/types/GameState";
import { boardLine, pack } from "../coach/value-net/boards";
const say = console.error.bind(console);
console.log = console.info = console.debug = console.warn = () => undefined;
const [out, first, count, every, samples, plays, weightText] = process.argv.slice(2) as string[];
const weights: any = { ...DEFAULT_WEIGHTS, ...JSON.parse(weightText!) };
const EVERY = Number(every), SAMPLES = Number(samples), PLAYS = Number(plays);
const stateOf = (g: HeadlessGame) => g.ctx.gameService.getState();
const fightOf = (board: Board) => { const sum: Record<string, number> = Object.fromEntries(BALL_FIGHT_FEATURES.map((n) => [n, 0])); for (const b of ballFocuses(board)) for (const [n, v] of Object.entries(ballFight(b))) if (n !== "theirsProne") sum[n]! += v as number; sum["theirsProne"] = ballFight(board).theirsProne ?? 0; return sum; };
const RIVAL = ["rivalToGoal", "rivalScores"] as const;
const rivalOf = (board: Board) => { let far = 0, soon = 0; for (const b of ballFocuses(board)) { const c = carrierOf(b); if (!c || c.teamId === board.us || firstBall(b).kind !== "carried") continue; const steps = toGoal(board, c.gridPosition, c.teamId); far += steps / board.goalScale; soon += Number(steps <= c.stats.MA + 2); } return [far, soon]; };
export const COLUMNS = [...FEATURES, ...BALL_FIGHT_FEATURES.map((n) => `b_${n}`), ...RIVAL, ...SCRUM_FEATURES];
async function playOn(save: any, us: string, seats: string[], index: number, plan: any, seed: number) {
  const game = new HeadlessGame({ matchSave: save, lazySnapshots: true, neverYields: true } as any); keepMatchFormat(DEATHBOWL_FORMAT);
  game.ctx.rng.restoreState({ ...game.ctx.rng.captureState(), currentSeed: seed });
  const start = { ...stateOf(game).score }, half2 = stateOf(game).turn.isHalf2, policy = createPlannerCoach({ weights }), rng = createCoachRng(sampleSeed(seed, index));
  const pts = () => seats.map((id) => stateOf(game).points?.[id] ?? 0);
  const opener = (await enumerateDecision(game, null)).candidates[index]; if (opener) await game.execute(opener.commands[0]);
  if (plan) policy.remember(game, plan);
  const over = () => stateOf(game).phase !== GamePhase.PLAY || stateOf(game).turn.isHalf2 !== half2;
  const step = async () => { const point = await enumerateDecision(game, null); if (point.candidates.length === 0) return true;
    const { index: at, openPath } = await policy.choose({ game, get snapshot() { return game.snapshot(); }, point, rng } as any); const c = point.candidates[at] ?? point.candidates[0]; if (!c) return true; const [one] = c.commands;
    for (const command of openPath && one.type === "move" ? [{ ...one, path: openPath }] : c.commands) if (!(await game.execute(command as any)).ok) return true; return false; };
  let stuck = false, today: number | null = null, td = 0;
  for (let i = 0; i < 400 && !stuck && !over() && stateOf(game).activeTeamId === us; i++) {
    if (today === null && Object.entries(stateOf(game).score).some(([t, n]) => n !== (start[t] ?? 0))) { td = 1; today = handOverScore(readBoard(game, us)); }
    stuck = await step();
  }
  const board = readBoard(game, us), f = features(board), b = fightOf(board), s = scrum(board), ended = over() ? 1 : 0;
  today ??= handOverScore(board); const cut = pts(), line = boardLine(board), full = evaluate(board);
  const facts = [...FEATURES.map((n) => f[n]), ...BALL_FIGHT_FEATURES.map((n) => b[n]!), ...rivalOf(board), ...SCRUM_FEATURES.map((n) => s[n])];
  let reply: number[] | null = null, next: number[] | null = null, was = false, turns = 0;
  for (let i = 0; i < 4000 && !stuck && !over(); i++) { const ours = stateOf(game).activeTeamId === us; if (!reply && ours) reply = pts(); if (was && !ours) { next ??= pts(); if (++turns >= 2) break; } was = ours; stuck = await step(); }
  return { y: [...cut, ...(reply ?? pts()), ...(next ?? pts()), ...pts(), today ?? NaN, full, td, ended, ...facts], line };
}
mkdirSync(path.join(out!, "boards"), { recursive: true }); writeFileSync(path.join(out!, "columns.json"), JSON.stringify(COLUMNS));
for (let seed = Number(first); seed < Number(first) + Number(count); seed++) {
  const y: number[] = [], k: number[] = [], lines: string[] = [], meta: string[] = []; let seen = 0, base: string | null = null, roots = 0; const t0 = Date.now();
  const coach = () => { const hard = createSearchCoach({ budget: { samples: 4, options: 4, cutAtHandOver: true }, weights } as any); return { name: "hard", async choose(c: any) {
    const { game, point } = c; const s = stateOf(game);
    if (point.phase === GamePhase.PLAY && !point.pending && !s.activePlayer && (seen++ + seed) % EVERY === 0) {
      const options = shortlist(c, weights, PLAYS), us = point.teamId, snap = game.snapshot(), at = snap.teams.findIndex((t: any) => t.id === us), seats = [0, 1, 2, 3].map((i) => snap.teams[(at + i) % 4]!.id);
      if (options.length > 1) { const save = game.matchSave(); base ??= JSON.stringify(save); const root = roots++; meta.push(JSON.stringify({ seed, root, half2: s.turn.isHalf2, turn: s.turn.turnNumber, points: seats.map((id) => s.points?.[id] ?? 0), options: options.map((o) => `${o.activation.action}/${o.activation.intent.kind} ${o.activation.value.toFixed(1)}`) }));
        for (let j = 0; j < SAMPLES; j++) for (const [i, o] of options.entries()) { const r = await playOn(save, us, seats, o.index, o.activation, sampleSeed((Math.imul(seed, 31) + root * 7919) >>> 0, j)); y.push(...r.y); lines.push(r.line); k.push(seed, root, i, j, s.turn.isHalf2 ? 1 : 0, s.turn.turnNumber); }
        keepMatchFormat(DEATHBOWL_FORMAT); } }
    return hard.choose(c); } }; };
  const rng = createCoachRng(seed ^ 0xca_7a), teams = seed % 2 ? deathbowlComputerTeams(4, [], () => rng.next()) : undefined;
  await runFourSeatMatch({ seed, rosters: teams ? (teams.map((t) => t.rosterName) as any) : rostersFor(seed), ...(teams && { teams }), coaches: [coach(), coach(), coach(), coach()] as any });
  writeFileSync(path.join(out!, "boards", `${seed}.br`), pack(lines)); if (base) writeFileSync(path.join(out!, "boards", `${seed}.base.json`), base);
  appendFileSync(path.join(out!, "Y.f32"), Buffer.from(Float32Array.from(y).buffer)); appendFileSync(path.join(out!, "K.i32"), Buffer.from(Int32Array.from(k).buffer)); appendFileSync(path.join(out!, "meta.jsonl"), meta.join("\n") + "\n");
  say(`${seed}: ${roots} positions, ${lines.length} rows, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
