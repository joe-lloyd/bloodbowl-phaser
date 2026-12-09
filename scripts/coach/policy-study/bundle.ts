import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type BuildOptions, build } from "esbuild";
import type { WorkerLaunch } from "../catalogue-study/workers";
import { FROZEN_TEAM_MODULES } from "./builders";

const NODE_BUILD: BuildOptions = {
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  logLevel: "error",
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
};

const FROZEN_MODULES = [
  "src/simulation/commands/shared.ts",
  "src/simulation/ai/search.ts",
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

export async function bundledWorkers(
  entry: string,
  frozen: string,
  dir: string
): Promise<BundledWorkers> {
  mkdirSync(dir, { recursive: true });
  const frozenBundle = path.join(dir, "frozen.mjs");
  await build({ ...NODE_BUILD, entryPoints: [entry], outfile: path.join(dir, "run.mjs") });
  await build({
    ...NODE_BUILD,
    stdin: { contents: frozenExports(frozen), resolveDir: frozen, loader: "ts" },
    outfile: frozenBundle,
  });
  const launcher = path.join(dir, "worker.mjs");
  writeFileSync(launcher, 'import "./run.mjs";\n');
  return {
    launch: {
      entry: launcher,
      args: ["--frozen-bundle", frozenBundle],
      execArgv: ["--single-threaded-gc"],
    },
    frozenBundle,
  };
}
