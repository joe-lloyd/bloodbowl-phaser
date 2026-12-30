import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { Roll } from "./loadedDice";

export interface HarvestedStep {
  c: unknown;
  save?: unknown;
  suspended: boolean;
  rolls: Roll[];
}

const OUT = process.env["HARVEST_OUT"] ?? "rust-recordings/harvest";
const QUERIES: ReadonlySet<unknown> = new Set(["state", "legal-actions", "offer-inducements"]);
const MOST_COMMANDS = 60;
const played = new Map<HeadlessGame, HarvestedStep[]>();
const known = new WeakMap<HeadlessGame, string>();
const watched = new WeakSet<(...args: never[]) => unknown>();

function watchDice(game: HeadlessGame): void {
  const { rng } = game.ctx;
  if (watched.has(rng.rollMultipleDice)) return;
  const real = rng.rollMultipleDice.bind(rng);
  const watching = (count: number, sides: number) => {
    const values = real(count, sides);
    const last = played.get(game)?.at(-1);
    last?.rolls.push(...values.map((value): Roll => [sides, value]));
    return values;
  };
  watched.add(watching);
  rng.rollMultipleDice = watching;
}

function savedNow(game: HeadlessGame) {
  if (game.isSuspended() || game.pendingDecision()) return undefined;
  try {
    return structuredClone(game.matchSave());
  } catch {
    return undefined;
  }
}

const boardOf = (save: object): string => JSON.stringify({ ...save, savedAt: 0, rng: null });

function changedSince(game: HeadlessGame): { save?: unknown } {
  const save = savedNow(game);
  return save === undefined || known.get(game) === boardOf(save) ? {} : { save };
}

const execute = HeadlessGame.prototype.execute;
HeadlessGame.prototype.execute = async function (command: unknown) {
  const type = (command as { type?: unknown } | null)?.type;
  if (QUERIES.has(type) || typeof type !== "string") return execute.call(this, command);
  const steps = played.get(this) ?? [];
  played.set(this, steps);
  if (steps.length < MOST_COMMANDS) {
    watchDice(this);
    steps.push({ c: structuredClone(command), suspended: this.isSuspended(), rolls: [], ...changedSince(this) });
  }
  const response = await execute.call(this, command);
  const save = savedNow(this);
  if (save !== undefined) known.set(this, boardOf(save));
  return response;
};

let count = 0;

afterEach(() => {
  const file = path.basename(expect.getState().testPath ?? "unknown").replace(/\.test\.tsx?$/, "");
  const cases = [...played.values()].filter(([first]) => first?.save !== undefined);
  played.clear();
  if (cases.length === 0) return;
  fs.mkdirSync(OUT, { recursive: true });
  for (const steps of cases) {
    count++;
    fs.writeFileSync(path.join(OUT, `${file}-${String(count)}.json.gz`), gzipSync(JSON.stringify(steps)));
  }
});
