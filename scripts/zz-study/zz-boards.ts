import { type GameFork, HeadlessGame } from "./src/headless/HeadlessGame";
import { readBoard } from "./src/simulation/ai/board";
import { driveOverScore, features, FEATURES, handOverScore } from "./src/simulation/ai/evaluate";
import { createPlannerCoach } from "./src/simulation/ai/planner";
import { sampleSeed, shortlist } from "./src/simulation/ai/search";
import { DEFAULT_WEIGHTS } from "./src/simulation/ai/weights";
import { noteFor } from "./src/simulation/ai/planner";
import { enumerateDecision } from "./src/simulation/candidates";
import { createCoachRng } from "./src/simulation/rng";
import { GamePhase, SubPhase } from "./src/types/GameState";
import * as chomp from "./__tests__/simulation/every-option/chompCases";
import * as clock from "./__tests__/simulation/every-option/clockCases";
const say = console.log.bind(console); console.log = console.info = console.debug = console.warn = () => undefined;
const HALF = true; const stateOf = (g: HeadlessGame) => g.ctx.gameService.getState(); const encodeOrBlank = (_b: any) => new Uint8Array(1); const boardLine = (_b: any) => "";
const OLD: any = { bias: -0.1758, half2: 0.01803, lead: 0.06786, ours: 0.4435, oursToGoal: -0.4651, oursMarks: -0.1013, oursCorners: 0.005253, oursInReach: 0.1964, theirs: -0.6432, theirsToGoal: 0.5769, theirsMarkers: 0.07557, theirsInReach: -0.2416, loose: -0.03458, looseNearer: 0.02782, standingOurs: 0.05287, standingTheirs: -0.03763, outOurs: 0.02475, outTheirs: -0.006205, rerollsOurs: 0.04578, rerollsTheirs: -0.04606, oursAtEnd: -0.4479, oursInReachAtEnd: -0.181, oursToGoalAtEnd: 0.498, goneOurs: -0.1824, goneTheirs: 0.1818, driveOver: 0.1389 };
async function playOn(root: GameFork, us: string, index: number, plan: any, seed: number) {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true, neverYields: true } as any);
  for (const c of root.since) await game.execute(c);
  game.ctx.rng.restoreState({ ...game.ctx.rng.captureState(), currentSeed: seed });
  const startScore = { ...stateOf(game).score }, half2 = stateOf(game).turn.isHalf2;
  const policy = createPlannerCoach({}), rng = createCoachRng(sampleSeed(seed, index));
  const opener = (await enumerateDecision(game, null)).candidates[index];
  if (opener) await game.execute(opener.commands[0]);
  if (plan) policy.remember(game, plan);
  const kick = { team: null as string | null };
  const step = async () => {
    const s = stateOf(game);
    if (s.subPhase === SubPhase.SETUP_KICKING) kick.team = s.activeTeamId;
    const point = await enumerateDecision(game, s.phase === GamePhase.PLAY ? null : kick.team);
    if (point.candidates.length === 0) return true;
    const { index: at, openPath } = await policy.choose({ game, get snapshot() { return game.snapshot(); }, point, rng } as any);
    const c = point.candidates[at] ?? point.candidates[0]; if (!c) return true;
    const [one] = c.commands;
    const commands = openPath && one.type === "move" ? [{ ...one, path: openPath }] : c.commands;
    for (const command of commands) { const r = await game.execute(command as any); if (command.type === "kick-ball") kick.team = point.teamId; if (!r.ok) return true; }
    return false;
  };
  const scored = (who: (t: string) => boolean) => Object.entries(stateOf(game).score).some(([t, n]) => who(t) && n !== (startScore[t] ?? 0));
  let kind = 3, stuck = false, first2: any = null;
  for (let i = 0; i < 200 && !stuck; i++) {
    const s = stateOf(game);
    if (scored(() => true) || s.phase !== GamePhase.PLAY) { kind = 1; break; }
    if (s.activeTeamId !== us) { kind = 0; break; }
    stuck = await step();
  }
  const board = readBoard(game, us);
  const receiver = kind !== 1 ? null : scored((t) => t === us) ? "them" : scored((t) => t !== us) ? "us" : null;
  const cut = kind === 1 ? driveOverScore(board, receiver) : handOverScore(board);
  const f = features(board);
  const row = { kind, receiver: receiver === "us" ? 1 : receiver === "them" ? -1 : 0, cut: cut ?? NaN, f: FEATURES.map((n) => f[n]), x: encodeOrBlank(board), line: boardLine(board), lead: board.lead };
  let halfLead: number | null = null, reply: number | null = null;
  for (let i = 0; i < 8000 && !stuck; i++) {
    const s = stateOf(game);
    if (reply === null && (s.activeTeamId === us || s.phase !== GamePhase.PLAY)) reply = readBoard(game, us).lead;
    if (halfLead === null && (s.turn.isHalf2 !== half2 || s.phase === GamePhase.HALFTIME || s.phase === GamePhase.GAME_OVER)) halfLead = readBoard(game, us).lead;
    if (s.phase === GamePhase.GAME_OVER || (HALF && halfLead !== null)) break;
    stuck = await step();
  }
  const done = stateOf(game).phase === GamePhase.GAME_OVER;
  return { ...row, halfLead: halfLead ?? NaN, finalLead: done ? readBoard(game, us).lead : NaN };
}


const cases = [...(chomp.CHOMP as any).cases, ...(clock.CLOCK as any).cases] as any[];
const names = process.argv.slice(3), N = Number(process.argv[2]);
for (const name of names) {
  const c = cases.find((x) => x.name?.includes(name)); if (!c) { say("no case " + name, cases.length); continue; }
  const game = await c.board(); const point = await enumerateDecision(game, null); const us = point.teamId;
  const options = shortlist({ game, point }, DEFAULT_WEIGHTS, 10); const root: GameFork = { save: game.matchSave(), since: [] } as any;
  say("== " + c.name);
  for (const o of options) {
    let now = 0, old = 0, truth = 0, sq = 0; const f = new Array(FEATURES.length).fill(0);
    for (let j = 0; j < N; j++) { const r = await playOn(root, us, o.index, o.activation, sampleSeed(77, j)); now += r.cut; const was = r.kind === 1 && r.cut === r.lead ? r.lead : r.lead + OLD.bias + FEATURES.reduce((s, n, i) => s + (OLD[n] ?? 0) * r.f[i]!, 0); old += was; truth += r.halfLead; sq += r.halfLead ** 2; r.f.forEach((v, i) => (f[i] += v)); }
    say(`${noteFor(o.activation).slice(0, 60).padEnd(60)} new ${(now / N).toFixed(3)} old ${(old / N).toFixed(3)} truth ${(truth / N).toFixed(3)} +- ${(1.96 * Math.sqrt((sq / N - (truth / N) ** 2) / N)).toFixed(3)}  ` + FEATURES.map((n, i) => [n, f[i] / N] as const).filter(([, v]) => Math.abs(v) > 0.02).map(([n, v]) => n + " " + v.toFixed(2)).join(" "));
  }
}
