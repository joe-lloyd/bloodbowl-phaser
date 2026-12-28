import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type CoverageGameType, coverageGameTypeOf } from "./action-coverage/play";
import { watchLead } from "./clearLead";
import { bundledWorker } from "./policy-study/bundle";
import { processPool } from "./policy-study/pool";

export const SEED_OPTIONS = {
  "game-type": { type: "string", default: "sevens" },
  games: { type: "string", default: "64" },
  seed: { type: "string", default: "1" },
  workers: { type: "string", default: "4" },
  worker: { type: "boolean", default: false },
} as const;

interface SeedValues {
  "game-type": string;
  games: string;
  seed: string;
  workers: string;
  worker: boolean;
  out: string;
}

type Common = Omit<SeedRun, "settings" | "play" | "merge">;

export function seedCommand(values: SeedValues, entry: string): { gameType: CoverageGameType; common: Common } {
  const gameType = coverageGameTypeOf(values["game-type"]);
  return {
    gameType,
    common: {
      entry: fileURLToPath(entry),
      args: process.argv.slice(2),
      label: gameType,
      out: values.out,
      first: Number(values.seed),
      games: Number(values.games),
      workers: Number(values.workers),
      worker: values.worker,
    },
  };
}

export interface SeedRun {
  entry: string;
  args: string[];
  label: string;
  out: string;
  first: number;
  games: number;
  workers: number;
  worker: boolean;
  settings: Readonly<Record<string, string | number | boolean>>;
  play: (seed: number) => Promise<unknown>;
  merge: (partFiles: string[]) => string;
  gainOf?: (partFile: string) => number | null;
}

function atomic(file: string, text: string): void {
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
}

const partsOf = (run: SeedRun) => `${run.out}.parts`;
const partFile = (run: SeedRun, seed: number) => path.join(partsOf(run), `${String(seed)}.json`);
const settingsFile = (run: SeedRun) => path.join(partsOf(run), "settings.json");

function claimParts(run: SeedRun, seeds: readonly number[]): void {
  mkdirSync(partsOf(run), { recursive: true });
  const wanted = JSON.stringify(run.settings);
  const stored = existsSync(settingsFile(run)) ? readFileSync(settingsFile(run), "utf8") : "unrecorded settings";
  if (stored !== wanted && seeds.some((seed) => existsSync(partFile(run, seed))))
    throw new Error(`${partsOf(run)} holds parts made with ${stored}, not ${wanted}. Delete it or choose another --out.`);
  atomic(settingsFile(run), wanted);
}

async function playOne(run: SeedRun, seed: number): Promise<void> {
  try {
    atomic(partFile(run, seed), JSON.stringify(await run.play(seed)));
    process.send?.({ done: String(seed) });
  } catch (error) {
    process.send?.({ error: `seed ${String(seed)}: ${String(error)}` });
  }
}

function work(run: SeedRun): void {
  console.log = () => undefined;
  console.info = () => undefined;
  console.debug = () => undefined;
  console.warn = () => undefined;
  process.on("message", (seed: number | false) => {
    if (seed === false) process.disconnect();
    else void playOne(run, seed);
  });
  process.send?.({ ready: true });
}

function watchParts(run: SeedRun, seeds: readonly number[]) {
  const { gainOf } = run;
  if (!gainOf) return { enough: () => false, kept: () => seeds };
  const watch = watchLead(seeds.length);
  return {
    enough: (done: string) => {
      const seed = Number(done);
      const file = partFile(run, seed);
      return watch.record(seed - run.first, gainOf(file));
    },
    kept: () => seeds.slice(0, watch.counted()),
  };
}

async function lead(run: SeedRun): Promise<void> {
  const seeds = Array.from({ length: run.games }, (_, i) => run.first + i);
  claimParts(run, seeds);
  const { enough, kept } = watchParts(run, seeds);
  const saved = seeds.filter((seed) => existsSync(partFile(run, seed)));
  const clear = saved.map((seed) => enough(String(seed))).at(-1) ?? false;
  const pending = clear ? [] : seeds.filter((seed) => !existsSync(partFile(run, seed)));
  const started = Date.now();
  const worker = await bundledWorker(run.entry, path.join(partsOf(run), "worker"));
  await processPool({ ...worker, args: run.args, enough }, pending, run.workers);
  atomic(run.out, run.merge(kept().map((seed) => partFile(run, seed))));
  rmSync(partsOf(run), { recursive: true, force: true });
  const minutes = ((Date.now() - started) / 60_000).toFixed(1);
  console.log(`${String(kept().length)} ${run.label} matches written to ${run.out} in ${minutes} minutes`);
}

export async function runSeeds(run: SeedRun): Promise<void> {
  if (run.worker) work(run);
  else await lead(run);
}
