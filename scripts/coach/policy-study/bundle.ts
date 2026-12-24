import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { NODE_BUILD, type WorkerLaunch } from "../catalogue-study/workers";
import { FROZEN_TEAM_MODULES } from "./builders";

const WORKER_FLAGS = [
  "--single-threaded-gc",
  "--min-semi-space-size=64",
  "--max-semi-space-size=64",
];

const FROZEN_MODULES = [
  "src/simulation/commands/shared.ts",
  "src/simulation/ai/search.ts",
  "src/simulation/ai/planner.ts",
  "src/game/variants/activeMatch.ts",
  ...FROZEN_TEAM_MODULES,
] as const;

const frozenExports = (frozen: string) =>
  FROZEN_MODULES.filter((file) => existsSync(path.join(frozen, file)))
    .map((file) => `export * from "./${file}";`)
    .join("\n");

interface BundledWorkers {
  launch: WorkerLaunch;
  frozenBundle: string;
}

export async function bundledWorker(entry: string, dir: string): Promise<WorkerLaunch> {
  mkdirSync(dir, { recursive: true });
  await build({ ...NODE_BUILD, entryPoints: [entry], outfile: path.join(dir, "run.mjs") });
  const launcher = path.join(dir, "worker.mjs");
  writeFileSync(launcher, 'import "./run.mjs";\n');
  return { entry: launcher, args: [], execArgv: WORKER_FLAGS };
}

export async function bundledWorkers(
  entry: string,
  frozen: string,
  dir: string
): Promise<BundledWorkers> {
  const launch = await bundledWorker(entry, dir);
  const frozenBundle = path.join(dir, "frozen.mjs");
  await build({
    ...NODE_BUILD,
    stdin: { contents: frozenExports(frozen), resolveDir: frozen, loader: "ts" },
    outfile: frozenBundle,
  });
  return {
    launch: { ...launch, args: ["--frozen-bundle", frozenBundle] },
    frozenBundle,
  };
}
