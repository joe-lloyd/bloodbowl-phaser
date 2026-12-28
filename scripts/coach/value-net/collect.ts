import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import type { GameFork } from "../../../src/headless/HeadlessGame";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { type Coach } from "../../../src/simulation/coach";
import { type Board } from "../../../src/simulation/ai/board";
import { evaluate, features, FEATURES } from "../../../src/simulation/ai/evaluate";
import { createPlayoutMemo, type PlayoutMemo } from "../../../src/simulation/ai/playoutMemo";
import {
  BUDGETS,
  type Playouts,
  createSearchCoach,
  scorePlayout,
} from "../../../src/simulation/ai/search";
import { encodeBoard } from "./valueEncoding";
import { boardLine, pack } from "./boards";
import { createCoachRng } from "../../../src/simulation/rng";
import { runMatch } from "../../../src/simulation/runMatch";
import {
  FOUR_TEAM_MATCH_TYPES,
  GAME_TYPES,
  type GameType,
  type MatchType,
} from "../../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import { GamePhase } from "../../../src/types/GameState";
import { stabilizeIds } from "../../../src/headless/createHeadlessGame";
import { labInventory } from "../policy-lab/teams";
import { runFourSeatMatch } from "../../../src/simulation/fourSeat";
import { rostersFor } from "../../../src/simulation/commands/fourSeat";
import { flag } from "./flag";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const MATCH_TYPES: readonly MatchType[] = [...GAME_TYPES, ...FOUR_TEAM_MATCH_TYPES];

interface Capture {
  line: string;
  bytes: Uint8Array;
  base: number;
  f: number[];
  turn: number;
  half2: boolean;
}

interface Shard {
  out: string;
  gameType: MatchType;
  seed: number;
  base: string | null;
  boards: Buffer[];
  lines: string[];
  x: Buffer[];
  y: number[];
  k: number[];
  roots: string[];
  declarations: number;
  rootsEvery: number;
}

function capture(board: Board): Capture {
  const f = features(board);
  return {
    line: boardLine(board),
    bytes: encodeBoard(board),
    base: evaluate(board),
    f: FEATURES.map((n) => f[n]),
    turn: board.gs.getState().turn.turnNumber,
    half2: board.half2,
  };
}

function record(shard: Shard, seen: Capture, label: number): void {
  shard.lines.push(seen.line);
  shard.x.push(Buffer.from(seen.bytes));
  shard.y.push(label, seen.base, ...seen.f, seen.turn);
  shard.k.push(shard.seed, MATCH_TYPES.indexOf(shard.gameType), seen.half2 ? 1 : 0);
}

function packLines(shard: Shard): void {
  if (shard.lines.length === 0) return;
  shard.boards.push(pack(shard.lines));
  shard.lines = [];
}

function loggingPlayouts(shard: Shard): Playouts {
  const memos = new WeakMap<GameFork, PlayoutMemo>();
  return async ({ root, us, indices, seeds, plans }) => {
    const memo = memos.get(root) ?? createPlayoutMemo();
    memos.set(root, memo);
    shard.base ??= JSON.stringify(root.save);
    const jobs = seeds.flatMap((seed) =>
      indices.map((index, k) => ({ seed, index, openingPlan: plans?.[k] }))
    );
    const scores: number[] = [];
    for (const job of jobs) {
      const seen: Capture[] = [];
      const handOver = (board: Board) => {
        seen.push(capture(board));
        return null;
      };
      const score = await scorePlayout({ root, us, memo, cut: { handOver }, ...job });
      for (const one of seen) record(shard, one, score);
      scores.push(score);
    }
    packLines(shard);
    return seeds.map((_, s) =>
      scores.slice(s * indices.length, (s + 1) * indices.length)
    );
  };
}

function loggingCoach(shard: Shard, samples: number): Coach {
  const search = createSearchCoach({
    budget: { samples, options: BUDGETS.hard.options },
    playouts: loggingPlayouts(shard),
  });
  return {
    name: "hard-logging",
    async choose(context) {
      const { game, point } = context;
      const declaring =
        point.phase === GamePhase.PLAY &&
        !point.pending &&
        !game.ctx.gameService.getState().activePlayer;
      if (declaring && shard.declarations++ % shard.rootsEvery === 0)
        shard.roots.push(
          JSON.stringify({ seed: shard.seed, gameType: shard.gameType, teamId: point.teamId, save: game.matchSave() })
        );
      return search.choose(context);
    },
  };
}

const bytesOf = (view: Float32Array | Int32Array) =>
  Buffer.from(view.buffer, view.byteOffset, view.byteLength);

function flushBoards(shard: Shard): void {
  packLines(shard);
  const boards = path.join(shard.out, "boards");
  mkdirSync(boards, { recursive: true });
  writeFileSync(path.join(boards, `${String(shard.seed)}.br`), Buffer.concat(shard.boards));
  if (shard.base) writeFileSync(path.join(boards, `${String(shard.seed)}.base.json`), shard.base);
  writeFileSync(path.join(shard.out, "features.json"), `${JSON.stringify(FEATURES)}\n`);
}

function flush(shard: Shard, rosters: readonly string[]): void {
  flushBoards(shard);
  const file = (name: string) => path.join(shard.out, name);
  appendFileSync(file("X.u8"), Buffer.concat(shard.x));
  appendFileSync(file("Y.f32"), bytesOf(Float32Array.from(shard.y)));
  appendFileSync(file("K.i32"), bytesOf(Int32Array.from(shard.k)));
  if (shard.roots.length > 0) appendFileSync(file("roots.jsonl"), shard.roots.join("\n") + "\n");
  appendFileSync(
    file("games.jsonl"),
    JSON.stringify({ seed: shard.seed, gameType: shard.gameType, rosters, rows: shard.x.length }) + "\n"
  );
}

interface Settings {
  gameType: MatchType;
  out: string;
  samples: number;
  rootsEvery: number;
}

const newShard = ({ out, gameType, rootsEvery }: Settings, seed: number): Shard => ({
  out,
  gameType,
  seed,
  base: null,
  boards: [],
  lines: [],
  x: [],
  y: [],
  k: [],
  roots: [],
  declarations: 0,
  rootsEvery,
});

const inventories = new Map<GameType, ReturnType<typeof labInventory>>();
function inventoryFor(gameType: GameType): ReturnType<typeof labInventory> {
  let found = inventories.get(gameType);
  if (!found) inventories.set(gameType, (found = labInventory(gameType)));
  return found;
}

async function playPair(settings: Settings, gameType: GameType, seed: number): Promise<void> {
  const pick = createCoachRng(seed);
  const variants = inventoryFor(gameType);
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
  const shard = newShard(settings, seed);
  const coach = () => loggingCoach(shard, settings.samples);
  await runMatch({ seed, rosters: [home.rosterName, away.rosterName], coaches: [coach(), coach()], game });
  flush(shard, [home.rosterName, away.rosterName]);
}

async function playFour(settings: Settings, seed: number): Promise<void> {
  const shard = newShard(settings, seed);
  const coach = () => loggingCoach(shard, settings.samples);
  const rosters = rostersFor(seed);
  await runFourSeatMatch({ seed, rosters, coaches: [coach(), coach(), coach(), coach()] });
  flush(shard, rosters);
}

async function playGame(settings: Settings, seed: number): Promise<void> {
  const { gameType } = settings;
  if (gameType === "deathbowl") await playFour(settings, seed);
  else await playPair(settings, gameType, seed);
}

function readSettings(args: readonly string[]) {
  const gameType = MATCH_TYPES.find((type) => type === flag(args, "game-type", ""));
  const seed = Number(flag(args, "seed", ""));
  const games = Number(flag(args, "games", ""));
  const out = flag(args, "out", "");
  if (!gameType || !Number.isSafeInteger(seed) || !Number.isSafeInteger(games) || !out)
    throw new Error("usage: collect.ts --game-type <type> --seed <first> --games <n> --out <dir> [--samples 4] [--roots-every 10]");
  return {
    gameType,
    seed,
    games,
    out,
    samples: Number(flag(args, "samples", "4")),
    rootsEvery: Number(flag(args, "roots-every", "10")),
  };
}

const playedSchema = z.object({ seed: z.number() });

function playedSeeds(out: string): Set<number> {
  const file = path.join(out, "games.jsonl");
  if (!existsSync(file)) return new Set();
  const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
  return new Set(lines.map((line) => parseJson(line, playedSchema).seed));
}

function refuseOtherFeatures(out: string): void {
  const file = path.join(out, "features.json");
  if (!existsSync(file)) return;
  const names = parseJson(readFileSync(file, "utf8"), z.array(z.string()));
  if (names.join(",") !== FEATURES.join(","))
    throw new Error(`${out} holds rows with other features. Collect into a new folder.`);
}

const settings = readSettings(process.argv.slice(2));
refuseOtherFeatures(settings.out);
mkdirSync(settings.out, { recursive: true });
const done = playedSeeds(settings.out);
for (let seed = settings.seed; seed < settings.seed + settings.games; seed++) {
  if (done.has(seed)) continue;
  const started = Date.now();
  await playGame(settings, seed);
  const seconds = Math.round((Date.now() - started) / 1000);
  process.stderr.write(`done ${String(seed)} ${String(seconds)}s\n`);
}
