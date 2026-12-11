import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { parseMatchSave } from "../../../src/boundary/matchSave";
import { type Board } from "../../../src/simulation/ai/board";
import { evaluate, features, FEATURES } from "../../../src/simulation/ai/evaluate";
import { rebuild, unpack } from "./boards";
import { flag } from "./flag";

console.log = () => undefined;
console.info = () => undefined;
console.debug = () => undefined;
console.warn = () => undefined;

const namesSchema = z.array(z.string());
const gameSchema = z.object({ seed: z.number(), rows: z.number() });

interface Logged {
  names: readonly string[];
  y: Float32Array;
  k: Int32Array;
}

interface Tally {
  logged: Logged;
  rows: number;
  mismatches: number;
  y: number[];
  k: number[];
}

const yWidth = (names: readonly string[]) => names.length + 3;

function arrayBuffer(file: string): ArrayBuffer {
  const buffer = readFileSync(file);
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
}

function readLogged(shard: string): Logged {
  const names = parseJson(readFileSync(path.join(shard, "features.json"), "utf8"), namesSchema);
  return {
    names,
    y: new Float32Array(arrayBuffer(path.join(shard, "Y.f32"))),
    k: new Int32Array(arrayBuffer(path.join(shard, "K.i32"))),
  };
}

function differs(logged: Logged, at: number, now: Record<string, number>): boolean {
  const start = at * yWidth(logged.names) + 2;
  return logged.names.some((name, i) => {
    const value = now[name];
    return value !== undefined && Math.abs(value - (logged.y[start + i] ?? NaN)) > 1e-4;
  });
}

function addRow(tally: Tally, at: number, board: Board): void {
  const { logged } = tally;
  const f = features(board);
  const label = logged.y[at * yWidth(logged.names)] ?? NaN;
  const turn = board.gs.getState().turn.turnNumber;
  tally.y.push(label, evaluate(board), ...FEATURES.map((name) => f[name]), turn);
  tally.k.push(...logged.k.subarray(at * 3, at * 3 + 3));
  if (differs(logged, at, f)) tally.mismatches++;
  tally.rows++;
}

function* refeatureGame(shard: string, seed: number, every: number) {
  const boards = path.join(shard, "boards");
  const saved = readFileSync(path.join(boards, `${String(seed)}.base.json`), "utf8");
  const base = parseMatchSave(saved);
  const packed = readFileSync(path.join(boards, `${String(seed)}.br`));
  const lines = unpack(packed);
  for (const [row, line] of lines.entries()) if (row % every === 0) yield { row, board: rebuild(base, line) };
}

function refeatureShard(shard: string, out: string, every: number): Tally {
  const tally: Tally = { logged: readLogged(shard), rows: 0, mismatches: 0, y: [], k: [] };
  const games = readFileSync(path.join(shard, "games.jsonl"), "utf8").split("\n").filter(Boolean);
  let offset = 0;
  for (const line of games) {
    const { seed, rows } = parseJson(line, gameSchema);
    for (const { row, board } of refeatureGame(shard, seed, every)) addRow(tally, offset + row, board);
    offset += rows;
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, "Y.f32"), Float32Array.from(tally.y));
  writeFileSync(path.join(out, "K.i32"), Int32Array.from(tally.k));
  writeFileSync(path.join(out, "features.json"), `${JSON.stringify(FEATURES)}\n`);
  return tally;
}

const folders = (at: string) =>
  readdirSync(at, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(at, entry.name));

const shardsOf = (data: string) =>
  folders(data)
    .flatMap((type) => folders(type))
    .filter((shard) => readdirSync(shard).includes("games.jsonl"));

const args = process.argv.slice(2);
const data = flag(args, "data", "");
const out = flag(args, "out", "");
const every = Number(flag(args, "every", "1"));
if (!data || !out || !Number.isSafeInteger(every) || every < 1)
  throw new Error("usage: refeature.ts --data <collect dir> --out <dir> [--every n] [--check]");
let checked = 0;
let wrong = 0;
for (const shard of shardsOf(data)) {
  const tally = refeatureShard(shard, path.join(out, path.relative(data, shard)), every);
  checked += tally.rows;
  wrong += tally.mismatches;
  process.stderr.write(`${shard}: ${String(tally.rows)} rows, ${String(tally.mismatches)} differ from the logged features\n`);
}
process.stderr.write(`${String(checked)} rows rebuilt, ${String(wrong)} differ from the logged features\n`);
if (args.includes("--check") && wrong > 0) throw new Error(`${String(wrong)} rebuilt rows differ from the logged features`);
