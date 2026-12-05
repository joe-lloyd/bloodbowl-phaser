import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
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
import { encodeBoard } from "../../../src/simulation/ai/valueEncoding";
import { createCoachRng } from "../../../src/simulation/rng";
import { runMatch } from "../../../src/simulation/runMatch";
import { GAME_TYPES, type GameType } from "../../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import { GamePhase } from "../../../src/types/GameState";
import { stabilizeIds } from "../../../src/headless/createHeadlessGame";
import { labInventory } from "../policy-lab/teams";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

interface Capture {
  bytes: Uint8Array;
  base: number;
  f: number[];
  turn: number;
  half2: boolean;
}

interface Shard {
  out: string;
  gameType: GameType;
  seed: number;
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
    bytes: encodeBoard(board),
    base: evaluate(board),
    f: FEATURES.map((n) => f[n]),
    turn: board.gs.getState().turn.turnNumber,
    half2: board.half2,
  };
}

function record(shard: Shard, seen: Capture, label: number): void {
  shard.x.push(Buffer.from(seen.bytes));
  shard.y.push(label, seen.base, ...seen.f, seen.turn);
  shard.k.push(shard.seed, GAME_TYPES.indexOf(shard.gameType), seen.half2 ? 1 : 0);
}

function loggingPlayouts(shard: Shard): Playouts {
  const memos = new WeakMap<GameFork, PlayoutMemo>();
  return async ({ root, us, indices, seeds, plans }) => {
    let memo = memos.get(root);
    if (!memo) memos.set(root, (memo = createPlayoutMemo()));
    const rows: number[][] = [];
    for (const seed of seeds) {
      const row: number[] = [];
      for (const [k, index] of indices.entries()) {
        const seen: Capture[] = [];
        const score = await scorePlayout({
          root, us, index, seed, openingPlan: plans?.[k], memo,
          handOver: (board) => {
            seen.push(capture(board));
            return null;
          },
        });
        for (const one of seen) record(shard, one, score);
        row.push(score);
      }
      rows.push(row);
    }
    return rows;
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

function flush(shard: Shard, rosters: readonly string[]): void {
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
  gameType: GameType;
  out: string;
  samples: number;
  rootsEvery: number;
}

async function playGame(settings: Settings, seed: number): Promise<void> {
  const { gameType, out, samples, rootsEvery } = settings;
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
  const shard: Shard = { out, gameType, seed, x: [], y: [], k: [], roots: [], declarations: 0, rootsEvery };
  await runMatch({
    seed,
    rosters: [home.rosterName, away.rosterName],
    coaches: [loggingCoach(shard, samples), loggingCoach(shard, samples)],
    game,
  });
  flush(shard, [home.rosterName, away.rosterName]);
}

function flag(args: readonly string[], name: string, fallback: string): string {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : (args[at + 1] ?? fallback);
}

function readSettings(args: readonly string[]) {
  const gameType = GAME_TYPES.find((type) => type === flag(args, "game-type", ""));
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

const settings = readSettings(process.argv.slice(2));
mkdirSync(settings.out, { recursive: true });
const done = playedSeeds(settings.out);
for (let seed = settings.seed; seed < settings.seed + settings.games; seed++) {
  if (done.has(seed)) continue;
  const started = Date.now();
  await playGame(settings, seed);
  const seconds = Math.round((Date.now() - started) / 1000);
  process.stderr.write(`done ${String(seed)} ${String(seconds)}s\n`);
}
