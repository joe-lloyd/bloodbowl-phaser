import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { harvestOutputDirectory } from "../../src/boundary/harvestEnvironment";
import type { Roll } from "./loadedDice";

export interface HarvestedStep {
  c: unknown;
  save?: unknown;
  suspended: boolean;
  rolls: Roll[];
}

const OUT = harvestOutputDirectory();
const QUERIES: ReadonlySet<unknown> = new Set(["state", "legal-actions", "offer-inducements"]);
const MOST_COMMANDS = 60;
const played = new Map<HeadlessGame, HarvestedStep[]>();
const known = new WeakMap<HeadlessGame, string>();
type RollMultipleDice = HeadlessGame["ctx"]["rng"]["rollMultipleDice"];
const watched = new WeakSet<RollMultipleDice>();

function isRollMultipleDice(value: unknown): value is RollMultipleDice {
  return typeof value === "function";
}

function watchDice(game: HeadlessGame): void {
  const { rng } = game.ctx;
  const current: unknown = Object.getOwnPropertyDescriptor(rng, "rollMultipleDice")?.value;
  if (isRollMultipleDice(current) && watched.has(current)) return;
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
  if (game.isSuspended() || game.pendingDecision()) return;
  try {
    return structuredClone(game.matchSave());
  } catch {
    return;
  }
}

const boardOf = (save: object): string => JSON.stringify({ ...save, savedAt: 0, rng: null });

function changedSince(game: HeadlessGame): { save?: unknown } {
  const save = savedNow(game);
  return save === undefined || known.get(game) === boardOf(save) ? {} : { save };
}

type ExecuteMethod = HeadlessGame["execute"];

function isExecuteMethod(value: unknown): value is ExecuteMethod {
  return typeof value === "function";
}

const executeDescriptor = Object.getOwnPropertyDescriptor(HeadlessGame.prototype, "execute");
if (!isExecuteMethod(executeDescriptor?.value)) throw new Error("HeadlessGame.execute is unavailable");
const execute = executeDescriptor.value;

function commandType(command: unknown): unknown {
  if (typeof command !== "object" || command === null || !("type" in command)) return undefined;
  return command.type;
}

async function trackedExecute(game: HeadlessGame, command: unknown): Promise<Awaited<ReturnType<ExecuteMethod>>> {
  const type = commandType(command);
  if (QUERIES.has(type) || typeof type !== "string") return execute.call(game, command);
  const steps = played.get(game) ?? [];
  played.set(game, steps);
  if (steps.length < MOST_COMMANDS) {
    watchDice(game);
    steps.push({ c: structuredClone(command), suspended: game.isSuspended(), rolls: [], ...changedSince(game) });
  }
  const response = await execute.call(game, command);
  const save = savedNow(game);
  if (save !== undefined) known.set(game, boardOf(save));
  return response;
}

HeadlessGame.prototype.execute = new Proxy(execute, {
  apply(_target, game: unknown, args: unknown[]) {
    if (!(game instanceof HeadlessGame)) throw new TypeError("HeadlessGame.execute has no game receiver");
    return trackedExecute(game, args[0]);
  },
});

class FileSequence {
  private value = 0;

  next(): number {
    this.value += 1;
    return this.value;
  }
}

const count = new FileSequence();

afterEach(() => {
  const file = path.basename(expect.getState().testPath ?? "unknown").replace(/\.test\.tsx?$/, "");
  const cases = [...played.values()].filter(([first]) => first?.save !== undefined);
  played.clear();
  if (cases.length === 0) return;
  fs.mkdirSync(OUT, { recursive: true });
  for (const steps of cases) {
    const filename = `${file}-${String(count.next())}.json.gz`;
    const output = JSON.stringify(steps);
    const compressed = gzipSync(output);
    fs.writeFileSync(path.join(OUT, filename), compressed);
  }
});
