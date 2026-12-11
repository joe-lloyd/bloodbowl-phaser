import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import {
  type GameFork,
  HeadlessGame,
} from "../../../src/headless/HeadlessGame";
import { stabilizeIds } from "../../../src/headless/createHeadlessGame";
import {
  GAME_TYPES,
  type GameType,
} from "../../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import { activeRules } from "../../../src/game/variants/activeMatch";
import type { Coach } from "../../../src/simulation/coach";
import { readBoard, type Board } from "../../../src/simulation/ai/board";
import {
  features,
  FEATURES,
  handOverScore,
} from "../../../src/simulation/ai/evaluate";
import { noteFor } from "../../../src/simulation/ai/planner";
import {
  createPlayoutMemo,
  type PlayoutMemo,
} from "../../../src/simulation/ai/playoutMemo";
import {
  BUDGETS,
  type PlayoutRound,
  type Playouts,
  createSearchCoach,
  hardCut,
  sampleSeed,
  scorePlayout,
} from "../../../src/simulation/ai/search";
import { DEFAULT_WEIGHTS } from "../../../src/simulation/ai/weights";
import { createCoachRng } from "../../../src/simulation/rng";
import { runMatch } from "../../../src/simulation/runMatch";
import { GamePhase } from "../../../src/types/GameState";
import { PlayerStatus, type Player } from "../../../src/types/Player";
import { playerValue } from "../../../src/types/Team";
import { labInventory } from "../policy-lab/teams";
import { flag } from "./flag";
import { type CapturedRow, type PlayedOn, playOn } from "./playOn";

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
  ourTurn: number;
  theirTurn: number;
  half2: boolean;
  lead: number;
  cut: number | null;
  f: number[];
  players: number[][];
  globals: number[];
}

const carries = (board: Board, player: Player) =>
  board.balls.some((b) => b.kind === "carried" && b.carrier.id === player.id);

function playerRow(
  board: Board,
  player: Player,
  serious: readonly string[]
): number[] {
  const { MA, ST, AG, AV } = player.stats;
  return [
    player.teamId === board.us ? 0 : 1,
    STATUS.indexOf(player.status),
    player.gridPosition ? 1 : 0,
    Math.round(playerValue(player) / 1000),
    MA,
    ST,
    AG,
    AV,
    carries(board, player) ? 1 : 0,
    serious.includes(player.id) ? 1 : 0,
    player.skills.length,
  ];
}

function playersOf(game: HeadlessGame, board: Board): number[][] {
  const gs = game.ctx.gameService;
  const serious = gs.getState().seriousKnockoutIds ?? [];
  const rival = board.rivals[0]?.team.id ?? "";
  const players = [
    ...(gs.getTeam(board.us)?.players ?? []),
    ...(gs.getTeam(rival)?.players ?? []),
  ];
  return players.map((p) => playerRow(board, p, serious));
}

function rowOf(game: HeadlessGame, side: string): Row {
  const board = readBoard(game, side);
  const gs = game.ctx.gameService;
  const f = features(board);
  const rules = activeRules();
  return {
    ourTurn: gs.getTurnNumber(side),
    theirTurn: gs.getTurnNumber(board.rivals[0]?.team.id ?? ""),
    half2: board.half2,
    lead: board.lead,
    cut: handOverScore(board),
    f: FEATURES.map((n) => Math.round(f[n] * 1e4) / 1e4),
    players: playersOf(game, board),
    globals: [
      rules.turnsPerHalf,
      rules.setup.maxOnPitch,
      rules.injuryTables.short === "beach-bowl" ? 1 : 0,
      board.rerolls,
    ],
  };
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

interface OptionRun {
  cut: number | undefined;
  cutKind: PlayedOn<Row>["cutKind"];
  receiver: PlayedOn<Row>["receiver"];
  today: number;
  startLead: number;
  halfLead: number | null;
  finalLead: number | null;
}

function optionMeta(round: PlayoutRound, k: number, labels: readonly string[]) {
  const index = round.indices[k] ?? -1;
  const plan = round.plans?.[k];
  const runs: OptionRun[] = [];
  return {
    index,
    label: labels[index] ?? "",
    ...(plan && {
      action: plan.action,
      intent: plan.intent.kind,
      note: noteFor(plan),
      value: Math.round(plan.value * 1000) / 1000,
    }),
    runs,
  };
}

interface Measure {
  settings: Settings;
  gameSeed: number;
  current: Current;
}

interface RowLine {
  k: number;
  j: number;
  us: string;
  played: PlayedOn<Row>;
}

const flipped = (value: number | null, flip: number) =>
  value === null ? null : flip * value;

function rowLines(
  { settings, gameSeed, current }: Measure,
  { k, j, us, played }: RowLine
): string[] {
  return played.rows.map(
    ({ side, kind, receiver, row }: CapturedRow<Row>, depth) => {
      const flip = side === us ? 1 : -1;
      return JSON.stringify({
        g: gameSeed,
        t: settings.gameType,
        n: current.number,
        k,
        j,
        depth,
        cutRow: kind === "cut",
        kind,
        receiver,
        mine: side === us,
        ourTurn: row.ourTurn,
        theirTurn: row.theirTurn,
        half2: row.half2,
        lead: row.lead,
        cut: row.cut,
        halfLead: flipped(played.halfLead, flip),
        finalLead: flipped(played.finalLead, flip),
        f: row.f,
        p: row.players,
        gl: row.globals,
      });
    }
  );
}

async function replayedRoot(root: GameFork): Promise<HeadlessGame> {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  for (const command of root.since) await game.execute(command);
  return game;
}

async function measure(job: Measure, round: PlayoutRound) {
  const { settings, gameSeed, current } = job;
  const base = (Math.imul(gameSeed, 31) + current.number * 7919) >>> 0;
  const started = Date.now();
  const startLead = readBoard(await replayedRoot(round.root), round.us).lead;
  const options = round.indices.map((_, k) =>
    optionMeta(round, k, current.labels)
  );
  const lines: string[] = [];
  for (let j = 0; j < settings.seeds; j++) {
    for (const [k, option] of options.entries()) {
      const request = {
        root: round.root,
        us: round.us,
        opening: { index: option.index, plan: round.plans?.[k] },
        seed: sampleSeed(base, j),
      };
      const played = await playOn(request, {
        scorers: [handOverScore],
        row: rowOf,
      });
      option.runs.push({
        cut: played.cuts[0],
        cutKind: played.cutKind,
        receiver: played.receiver,
        today: played.today,
        startLead,
        halfLead: played.halfLead,
        finalLead: played.finalLead,
      });
      lines.push(...rowLines(job, { k, j, us: round.us, played }));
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
  appendFileSync(
    path.join(settings.out, "searches.jsonl"),
    JSON.stringify(record) + "\n"
  );
  if (lines.length > 0)
    appendFileSync(
      path.join(settings.out, "rows.jsonl"),
      lines.join("\n") + "\n"
    );
}

function cutPlayouts(memos: WeakMap<GameFork, PlayoutMemo>): Playouts {
  return async (round) => {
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
            cut: hardCut(true),
          })
        );
      rows.push(row);
    }
    return rows;
  };
}

function measuring(
  settings: Settings,
  gameSeed: number,
  counter: Counter
): Coach {
  const plain = cutPlayouts(new WeakMap());
  const current: Current = {
    fresh: false,
    number: 0,
    kind: "",
    pending: null,
    turn: 0,
    half2: false,
    labels: [],
  };
  const playouts: Playouts = async (round) => {
    if (current.fresh) {
      current.fresh = false;
      current.number = counter.searches++;
      const inBudget = Date.now() - counter.startedAt < settings.budgetMs;
      if (inBudget && (current.number + gameSeed) % settings.every === 0) {
        counter.sampled++;
        await measure({ settings, gameSeed, current }, round);
      }
    }
    return plain(round);
  };
  const hard = createSearchCoach({
    name: "hard",
    budget: {
      samples: settings.samples,
      options: BUDGETS.hard.options,
      cutAtHandOver: true,
    },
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

function lineup(gameType: GameType, seed: number) {
  const pick = createCoachRng(seed);
  const variants = labInventory(gameType);
  const teams = [pick.pick(variants), pick.pick(variants)].map((v, i) =>
    stabilizeIds(structuredClone(v.team), `team${String(i + 1)}`)
  );
  const [home, away] = teams;
  if (!home || !away) throw new Error("No lab teams for this game type");
  return { home, away };
}

async function playGame(settings: Settings, seed: number): Promise<void> {
  const { gameType, out } = settings;
  const { home, away } = lineup(gameType, seed);
  const { venues } = gameTypeRules(gameType);
  const format = { gameType, venue: venues[seed % venues.length] ?? venues[0] };
  const game = new HeadlessGame({
    seed,
    teams: [home, away],
    startingPhase: GamePhase.SETUP,
    format,
  });
  const started = Date.now();
  const counter: Counter = { searches: 0, sampled: 0, startedAt: started };
  const coaches: [Coach, Coach] = [
    measuring(settings, seed, counter),
    measuring(settings, seed, counter),
  ];
  await runMatch({
    seed,
    rosters: [home.rosterName, away.rosterName],
    coaches,
    game,
  });
  const { searches, sampled } = counter;
  const score = game.ctx.gameService.getState().score;
  const summary = {
    seed,
    gameType,
    rosters: [home.rosterName, away.rosterName],
    score,
    searches,
    sampled,
    ms: Date.now() - started,
  };
  appendFileSync(path.join(out, "games.jsonl"), JSON.stringify(summary) + "\n");
}

function readSettings(args: readonly string[]) {
  const gameType = GAME_TYPES.find(
    (type) => type === flag(args, "game-type", "")
  );
  const seed = Number(flag(args, "seed", ""));
  const games = Number(flag(args, "games", ""));
  const out = flag(args, "out", "");
  if (
    !gameType ||
    !Number.isSafeInteger(seed) ||
    !Number.isSafeInteger(games) ||
    !out
  )
    throw new Error(
      "usage: halfEnd.ts --game-type <type> --seed <first> --games <n> --out <dir> [--samples 4] [--every 6] [--seeds 4] [--budget-min 45]"
    );
  const settings: Settings = {
    gameType,
    out,
    samples: Number(flag(args, "samples", "4")),
    every: Number(flag(args, "every", "6")),
    seeds: Number(flag(args, "seeds", "4")),
    budgetMs: Number(flag(args, "budget-min", "45")) * 60_000,
  };
  return { settings, seed, games };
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
  const seconds = Math.round((Date.now() - started) / 1000);
  process.stderr.write(`done ${String(seed)} ${String(seconds)}s\n`);
}
