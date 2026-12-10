import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { type GameFork, HeadlessGame } from "../../../src/headless/HeadlessGame";
import { stabilizeIds } from "../../../src/headless/createHeadlessGame";
import { GAME_TYPES, type GameType } from "../../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import { activeRules } from "../../../src/game/variants/activeMatch";
import { enumerateDecision } from "../../../src/simulation/candidates";
import type { Coach } from "../../../src/simulation/coach";
import type { Activation } from "../../../src/simulation/ai/activations";
import { readBoard, type Board } from "../../../src/simulation/ai/board";
import { evaluate, features, FEATURES, handOverScore } from "../../../src/simulation/ai/evaluate";
import { createPlannerCoach, noteFor } from "../../../src/simulation/ai/planner";
import { createPlayoutMemo, type PlayoutMemo } from "../../../src/simulation/ai/playoutMemo";
import {
  BUDGETS,
  type PlayoutRound,
  type Playouts,
  createSearchCoach,
  sampleSeed,
  scorePlayout,
} from "../../../src/simulation/ai/search";
import { DEFAULT_WEIGHTS } from "../../../src/simulation/ai/weights";
import { createCoachRng } from "../../../src/simulation/rng";
import { runMatch } from "../../../src/simulation/runMatch";
import { GamePhase, SubPhase } from "../../../src/types/GameState";
import { PlayerStatus, type Player } from "../../../src/types/Player";
import { playerValue } from "../../../src/types/Team";
import { labInventory } from "../policy-lab/teams";
import { flag } from "./flag";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const STATUS = [
  PlayerStatus.ACTIVE,
  PlayerStatus.PRONE,
  PlayerStatus.STUNNED,
  PlayerStatus.KO,
  PlayerStatus.INJURED,
  PlayerStatus.DEAD,
  PlayerStatus.RESERVE,
  PlayerStatus.REMOVED,
];

interface Settings {
  gameType: GameType;
  out: string;
  samples: number;
  every: number;
  seeds: number;
  budgetMs: number;
}

interface Counter {
  searches: number;
  sampled: number;
  startedAt: number;
}

interface Row {
  side: string;
  ourTurn: number;
  theirTurn: number;
  half2: boolean;
  lead: number;
  cut: number | null;
  f: number[];
  players: number[][];
  globals: number[];
}

function playerRow(board: Board, player: Player, serious: readonly string[]): number[] {
  const status = STATUS.indexOf(player.status);
  const onPitch = player.gridPosition ? 1 : 0;
  const carrying = board.balls.some((b) => b.kind === "carried" && b.carrier.id === player.id) ? 1 : 0;
  return [
    player.teamId === board.us ? 0 : 1,
    status,
    onPitch,
    Math.round(playerValue(player) / 1000),
    player.stats.MA,
    player.stats.ST,
    player.stats.AG,
    player.stats.AV,
    carrying,
    serious.includes(player.id) ? 1 : 0,
    player.skills.length,
  ];
}

function rowOf(game: HeadlessGame, side: string): Row {
  const board = readBoard(game, side);
  const gs = game.ctx.gameService;
  const state = gs.getState();
  const rival = board.rivals[0]?.team.id ?? "";
  const serious = state.seriousKnockoutIds ?? [];
  const f = features(board);
  const players = [...(gs.getTeam(side)?.players ?? []), ...(gs.getTeam(rival)?.players ?? [])].map((p) =>
    playerRow(board, p, serious)
  );
  const rules = activeRules();
  return {
    side,
    ourTurn: gs.getTurnNumber(side),
    theirTurn: gs.getTurnNumber(rival),
    half2: board.half2,
    lead: board.lead,
    cut: handOverScore(board),
    f: FEATURES.map((n) => Math.round(f[n] * 1e4) / 1e4),
    players,
    globals: [rules.turnsPerHalf, rules.setup.maxOnPitch, rules.injuryTables.short === "beach-bowl" ? 1 : 0, board.rerolls],
  };
}

interface Opening {
  index: number;
  plan: Activation | undefined;
}

interface Extended {
  cut: number;
  cutKind: "hand-over" | "stop";
  startLead: number;
  halfLead: number | null;
  finalLead: number | null;
  rows: (Row & { cutRow: boolean })[];
}

const leadFor = (game: HeadlessGame, side: string) => readBoard(game, side).lead;

async function replayed(root: GameFork): Promise<HeadlessGame> {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  for (const command of root.since) await game.execute(command);
  return game;
}

async function step(
  game: HeadlessGame,
  policy: ReturnType<typeof createPlannerCoach>,
  rng: ReturnType<typeof createCoachRng>,
  kicking: { team: string | null }
): Promise<boolean> {
  const state = game.ctx.gameService.getState();
  if (state.subPhase === SubPhase.SETUP_KICKING) kicking.team = state.activeTeamId;
  const point = await enumerateDecision(game, state.phase === GamePhase.PLAY ? null : kicking.team);
  if (point.candidates.length === 0) return true;
  const { index } = await policy.choose({
    game,
    get snapshot() {
      return game.snapshot();
    },
    point,
    rng,
  });
  const candidate = point.candidates[index] ?? point.candidates[0];
  if (!candidate) return true;
  let refused = false;
  for (const command of candidate.commands) {
    const result = await game.execute(command);
    if (!result.ok) refused = true;
    if (command.type === "kick-ball") kicking.team = point.teamId;
    if (refused) break;
  }
  return refused;
}

const scoreOf = (game: HeadlessGame) => JSON.stringify(game.ctx.gameService.getState().score);

async function extended(root: GameFork, us: string, opening: Opening, seed: number): Promise<Extended> {
  const game = await replayed(root);
  const dice = game.ctx.rng.captureState();
  game.ctx.rng.restoreState({ ...dice, currentSeed: seed });
  const gs = game.ctx.gameService;
  const startScore = scoreOf(game);
  const startLead = leadFor(game, us);
  const first = await enumerateDecision(game, null);
  const opener = first.candidates[opening.index];
  if (opener) await game.execute(opener.commands[0]);
  const policy = createPlannerCoach({ weights: DEFAULT_WEIGHTS });
  if (opening.plan) policy.remember(game, opening.plan);
  const rng = createCoachRng(sampleSeed(seed, opening.index));
  const kicking = { team: null as string | null };
  const rows: (Row & { cutRow: boolean })[] = [];
  let cut: number | null = null;
  let cutKind: Extended["cutKind"] = "stop";
  let handedOver = false;
  let wasOurs = gs.getState().activeTeamId === us;
  let refused = false;
  for (let s = 0; s < 200 && cut === null; s++) {
    const state = gs.getState();
    const ours = state.activeTeamId === us;
    handedOver ||= !ours;
    const over =
      scoreOf(game) !== startScore ||
      state.phase !== GamePhase.PLAY ||
      (handedOver && ours && !game.pendingDecision());
    if (over || refused) break;
    if (wasOurs && !ours) {
      const row = rowOf(game, us);
      cut = row.cut;
      cutKind = "hand-over";
      rows.push({ ...row, cutRow: true });
      break;
    }
    wasOurs = ours;
    refused = await step(game, policy, rng, kicking);
  }
  if (cut === null) cut = evaluate(readBoard(game, us));
  const half2 = gs.getState().turn.isHalf2;
  let halfLead: number | null = null;
  let active = gs.getState().activeTeamId;
  let inPlay = gs.getState().phase === GamePhase.PLAY;
  for (let s = 0; s < 8000; s++) {
    const state = gs.getState();
    if (halfLead === null && (state.turn.isHalf2 !== half2 || state.phase === GamePhase.HALFTIME || state.phase === GamePhase.GAME_OVER))
      halfLead = leadFor(game, us);
    if (state.phase === GamePhase.GAME_OVER) break;
    const playing = state.phase === GamePhase.PLAY;
    if (playing && inPlay && state.activeTeamId !== active && active)
      rows.push({ ...rowOf(game, active), cutRow: false });
    active = state.activeTeamId;
    inPlay = playing;
    if (await step(game, policy, rng, kicking)) break;
  }
  const over = gs.getState().phase === GamePhase.GAME_OVER;
  return { cut, cutKind, startLead, halfLead, finalLead: over ? leadFor(game, us) : null, rows };
}

interface Current {
  fresh: boolean;
  number: number;
  kind: string;
  pending: string | null;
  turn: number;
  half2: boolean;
  labels: string[];
}

function optionMeta(round: PlayoutRound, k: number, labels: readonly string[]) {
  const index = round.indices[k] ?? -1;
  const plan = round.plans?.[k];
  return {
    index,
    label: labels[index] ?? "",
    ...(plan && { action: plan.action, intent: plan.intent.kind, note: noteFor(plan), value: Math.round(plan.value * 1000) / 1000 }),
  };
}

async function measure(settings: Settings, gameSeed: number, round: PlayoutRound, current: Current) {
  const base = (Math.imul(gameSeed, 31) + current.number * 7919) >>> 0;
  const started = Date.now();
  const options = round.indices.map((_, k) => ({
    ...optionMeta(round, k, current.labels),
    runs: [] as Omit<Extended, "rows">[],
  }));
  const rowLines: string[] = [];
  for (let j = 0; j < settings.seeds; j++) {
    const seed = sampleSeed(base, j);
    for (const [k, option] of options.entries()) {
      const { rows, ...run } = await extended(round.root, round.us, { index: option.index, plan: round.plans?.[k] }, seed);
      option.runs.push(run);
      for (const [depth, row] of rows.entries()) {
        const mine = row.side === round.us;
        const flip = mine ? 1 : -1;
        rowLines.push(
          JSON.stringify({
            g: gameSeed,
            t: settings.gameType,
            n: current.number,
            k,
            j,
            depth,
            cutRow: row.cutRow,
            mine,
            ourTurn: row.ourTurn,
            theirTurn: row.theirTurn,
            half2: row.half2,
            lead: row.lead,
            cut: row.cut,
            halfLead: run.halfLead === null ? null : flip * run.halfLead,
            finalLead: run.finalLead === null ? null : flip * run.finalLead,
            f: row.f,
            p: row.players,
            gl: row.globals,
          })
        );
      }
    }
  }
  const record = {
    g: gameSeed,
    t: settings.gameType,
    n: current.number,
    us: round.us,
    kind: current.kind,
    pending: current.pending,
    turn: current.turn,
    half2: current.half2,
    options,
    ms: Date.now() - started,
  };
  appendFileSync(path.join(settings.out, "searches.jsonl"), JSON.stringify(record) + "\n");
  if (rowLines.length > 0) appendFileSync(path.join(settings.out, "rows.jsonl"), rowLines.join("\n") + "\n");
}

function measuring(settings: Settings, gameSeed: number, counter: Counter): Coach {
  const memos = new WeakMap<GameFork, PlayoutMemo>();
  const current: Current = { fresh: false, number: 0, kind: "", pending: null, turn: 0, half2: false, labels: [] };
  const playouts: Playouts = async (round) => {
    if (current.fresh) {
      current.fresh = false;
      current.number = counter.searches++;
      const inBudget = Date.now() - counter.startedAt < settings.budgetMs;
      if (inBudget && (current.number + gameSeed) % settings.every === 0) {
        counter.sampled++;
        await measure(settings, gameSeed, round, current);
      }
    }
    const memo = memos.get(round.root) ?? createPlayoutMemo();
    memos.set(round.root, memo);
    const rows: number[][] = [];
    for (const seed of round.seeds) {
      const row: number[] = [];
      for (const [k, index] of round.indices.entries())
        row.push(
          await scorePlayout({
            root: round.root,
            us: round.us,
            index,
            seed,
            w: DEFAULT_WEIGHTS,
            openingPlan: round.plans?.[k],
            memo,
            handOver: handOverScore,
          })
        );
      rows.push(row);
    }
    return rows;
  };
  const hard = createSearchCoach({
    name: "hard",
    budget: { samples: settings.samples, options: BUDGETS.hard.options, cutAtHandOver: true },
    playouts,
  });
  return {
    name: "hard",
    async choose(context) {
      const state = context.game.ctx.gameService.getState();
      Object.assign(current, {
        fresh: true,
        kind: context.point.pending ? "answer" : "declare",
        pending: context.point.pending?.type ?? null,
        turn: state.turn.turnNumber,
        half2: state.turn.isHalf2,
        labels: context.point.candidates.map((c) => c.label),
      });
      const choice = await hard.choose(context);
      current.fresh = false;
      return choice;
    },
  };
}

async function playGame(settings: Settings, seed: number): Promise<void> {
  const { gameType, out } = settings;
  const pick = createCoachRng(seed);
  const variants = labInventory(gameType);
  const teams = [pick.pick(variants), pick.pick(variants)].map((v, i) =>
    stabilizeIds(structuredClone(v.team), `team${String(i + 1)}`)
  );
  const [home, away] = teams;
  if (!home || !away) throw new Error("No lab teams for this game type");
  const { venues } = gameTypeRules(gameType);
  const game = new HeadlessGame({
    seed,
    teams: [home, away],
    startingPhase: GamePhase.SETUP,
    format: { gameType, venue: venues[seed % venues.length] ?? venues[0] },
  });
  const started = Date.now();
  const counter: Counter = { searches: 0, sampled: 0, startedAt: started };
  await runMatch({
    seed,
    rosters: [home.rosterName, away.rosterName],
    coaches: [measuring(settings, seed, counter), measuring(settings, seed, counter)],
    game,
  });
  appendFileSync(
    path.join(out, "games.jsonl"),
    JSON.stringify({
      seed,
      gameType,
      rosters: [home.rosterName, away.rosterName],
      score: game.ctx.gameService.getState().score,
      searches: counter.searches,
      sampled: counter.sampled,
      ms: Date.now() - started,
    }) + "\n"
  );
}

function readSettings(args: readonly string[]) {
  const gameType = GAME_TYPES.find((type) => type === flag(args, "game-type", ""));
  const seed = Number(flag(args, "seed", ""));
  const games = Number(flag(args, "games", ""));
  const out = flag(args, "out", "");
  if (!gameType || !Number.isSafeInteger(seed) || !Number.isSafeInteger(games) || !out)
    throw new Error("usage: halfEnd.ts --game-type <type> --seed <first> --games <n> --out <dir> [--samples 4] [--every 6] [--seeds 4] [--budget-min 45]");
  return {
    settings: {
      gameType,
      out,
      samples: Number(flag(args, "samples", "4")),
      every: Number(flag(args, "every", "6")),
      seeds: Number(flag(args, "seeds", "4")),
      budgetMs: Number(flag(args, "budget-min", "45")) * 60_000,
    },
    seed,
    games,
  };
}

const playedSchema = z.object({ seed: z.number() });

function playedSeeds(out: string): Set<number> {
  const file = path.join(out, "games.jsonl");
  if (!existsSync(file)) return new Set();
  const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
  return new Set(lines.map((line) => parseJson(line, playedSchema).seed));
}

const { settings, seed: first, games } = readSettings(process.argv.slice(2));
mkdirSync(settings.out, { recursive: true });
const done = playedSeeds(settings.out);
for (let seed = first; seed < first + games; seed++) {
  if (done.has(seed)) continue;
  const started = Date.now();
  await playGame(settings, seed);
  process.stderr.write(`done ${String(seed)} ${String(Math.round((Date.now() - started) / 1000))}s\n`);
}
