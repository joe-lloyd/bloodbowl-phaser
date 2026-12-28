import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type GameFork, HeadlessGame } from "./src/headless/HeadlessGame";
import { stabilizeIds } from "./src/headless/createHeadlessGame";
import { GAME_TYPES, type GameType } from "./src/game/variants/gameTypes";
import { gameTypeRules } from "./src/game/variants/gameTypeRules";
import type { Coach } from "./src/simulation/coach";
import { readBoard } from "./src/simulation/ai/board";
import { driveOverScore, features, FEATURES, handOverScore } from "./src/simulation/ai/evaluate";
import { createPlannerCoach } from "./src/simulation/ai/planner";
import { createSearchCoach, sampleSeed, shortlist } from "./src/simulation/ai/search";
import { DEFAULT_WEIGHTS, GAME_TYPE_WEIGHTS } from "./src/simulation/ai/weights";
import { enumerateDecision } from "./src/simulation/candidates";
import { createCoachRng } from "./src/simulation/rng";
import { runMatch } from "./src/simulation/runMatch";
import { GamePhase, SubPhase } from "./src/types/GameState";
import { labInventory } from "./scripts/coach/policy-lab/teams";
import { encodeBoard } from "./scripts/coach/value-net/valueEncoding";
import { boardLine, pack } from "./scripts/coach/value-net/boards";
const say = console.error.bind(console);
console.log = console.info = console.debug = console.warn = () => undefined;
const [typeName, first, games, out, every = "8", seeds = "16", wide = "10"] = process.argv.slice(2) as string[];
const gameType = GAME_TYPES.find((t) => t === typeName)! as GameType;
const HALF = process.env["ZZ_HALF"] === "1";
const EVERY = Number(every), SEEDS = Number(seeds), WIDE = Number(wide);
const stateOf = (g: HeadlessGame) => g.ctx.gameService.getState();
interface Shard { x: Buffer[]; y: number[]; k: number[]; lines: string[]; meta: string[]; base: string | null }
const encodeOrBlank = (b: any) => { try { return encodeBoard(b); } catch { return new Uint8Array(1001); } };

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

async function measure(shard: Shard, context: any, seed: number, rootNo: number) {
  const { game, point } = context, us = point.teamId;
  const w = { ...DEFAULT_WEIGHTS, ...GAME_TYPE_WEIGHTS[gameType] };
  const options = shortlist(context, w, WIDE);
  if (options.length < 2) return;
  const root: GameFork = { save: game.matchSave(), since: [] } as any;
  shard.base ??= JSON.stringify(root.save);
  const s = stateOf(game), startLead = readBoard(game, us).lead;
  const base = (Math.imul(seed, 31) + rootNo * 7919) >>> 0;
  shard.meta.push(JSON.stringify({ seed, root: rootNo, type: gameType, half2: s.turn.isHalf2, turn: s.turn.turnNumber, lead: startLead, options: options.map((o) => ({ value: Math.round(o.activation.value * 1000) / 1000, action: o.activation.action, intent: (o.activation as any).intent?.kind })) }));
  for (let j = 0; j < SEEDS; j++)
    for (const [k, o] of options.entries()) {
      const r = await playOn(root, us, o.index, o.activation, sampleSeed(base, j));
      shard.x.push(Buffer.from(r.x)); shard.lines.push(r.line);
      shard.y.push(r.halfLead, r.finalLead, r.cut, r.receiver, r.lead, ...r.f);
      shard.k.push(seed, GAME_TYPES.indexOf(gameType), rootNo, k, j, r.kind, s.turn.isHalf2 ? 1 : 0, startLead);
    }
}

async function playGame(seed: number) {
  const shard: Shard = { x: [], y: [], k: [], lines: [], meta: [], base: null };
  const pick = createCoachRng(seed), variants = labInventory(gameType);
  const teams = [pick.pick(variants), pick.pick(variants)].map((v, i) => stabilizeIds(structuredClone(v.team), `team${i + 1}`));
  const { venues } = gameTypeRules(gameType);
  const game = new HeadlessGame({ seed, teams: teams as any, startingPhase: GamePhase.SETUP, format: { gameType, venue: venues[seed % venues.length] ?? venues[0] } as any });
  let seen = 0;
  const coach = (): Coach => {
    const hard = createSearchCoach({ budget: { samples: 4, options: 4, cutAtHandOver: true } });
    return { name: "hard", async choose(context) {
      const { game: g, point } = context;
      if (point.phase === GamePhase.PLAY && !point.pending && !stateOf(g).activePlayer && (seen++ + seed) % EVERY === 0) await measure(shard, context, seed, seen);
      return hard.choose(context);
    } };
  };
  await runMatch({ seed, rosters: [teams[0]!.rosterName, teams[1]!.rosterName] as any, coaches: [coach(), coach()], game });
  const f = (n: string) => path.join(out!, n);
  mkdirSync(f("boards"), { recursive: true });
  writeFileSync(f(`boards/${seed}.br`), pack(shard.lines)); if (shard.base) writeFileSync(f(`boards/${seed}.base.json`), shard.base);
  writeFileSync(f("features.json"), JSON.stringify(FEATURES));
  appendFileSync(f("X.u8"), Buffer.concat(shard.x));
  appendFileSync(f("Y.f32"), Buffer.from(Float32Array.from(shard.y).buffer));
  appendFileSync(f("K.i32"), Buffer.from(Int32Array.from(shard.k).buffer));
  if (shard.meta.length) appendFileSync(f("meta.jsonl"), shard.meta.join("\n") + "\n");
  appendFileSync(f("games.jsonl"), JSON.stringify({ seed, gameType, rows: shard.x.length, roots: shard.meta.length }) + "\n");
  return shard.x.length;
}
mkdirSync(out!, { recursive: true });
const done = existsSync(path.join(out!, "games.jsonl")) ? new Set(readFileSync(path.join(out!, "games.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).seed)) : new Set();
for (let seed = Number(first); seed < Number(first) + Number(games); seed++) {
  if (done.has(seed)) continue;
  const t = Date.now();
  try { const rows = await playGame(seed); say(`${gameType} ${seed}: ${rows} rows, ${((Date.now() - t) / 1000).toFixed(0)} s`); }
  catch (e) { say(`${gameType} ${seed} failed: ${String((e as Error).stack).slice(0, 400)}`); }
}
