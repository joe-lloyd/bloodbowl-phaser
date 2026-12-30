import { spawnSync } from "node:child_process";
import path from "node:path";
import { readFileSync } from "node:fs";
import { z } from "zod";
import type { InducementInventoryEntry } from "../types/Inducements";
import type { HeadlessCommand } from "../headless/protocol";
import type { MatchSave } from "../headless/serialization";
import { cargoEnvironment } from "./cargo";
import { parseJson } from "./json";

const environment = z.object({
  BB_SIM_ENGINE: z.enum(["rust", "typescript"]).optional(),
  TYPESAFE_API_KEY: z.string().optional(),
  TYPESAFE_MODEL: z.string().optional(),
});

export function simulatorEnvironment() {
  return environment.parse(process.env);
}

export function weightSource(file: string): unknown {
  return parseJson(readFileSync(file, "utf8"), z.record(z.string(), z.unknown()));
}

const index = z.int().nonnegative();
const choice = z.union([z.tuple([index]), z.tuple([index, z.string()])]);
const reply = z.object({
  choices: z.array(choice),
  checksum: z.string().regex(/^[0-9a-f]{8}$/),
});

export interface SimulationSeat {
  level: "heuristic" | "random" | "planner" | "hard" | "legend";
  weights?: object;
}

export interface SimulatorOpening {
  save: MatchSave;
  purchases?: HeadlessCommand[];
}

interface Request extends SimulatorOpening {
  inventory?: InducementInventoryEntry[];
  seed: number;
  kicker?: string;
  limit: number;
  coaches: [SimulationSeat, SimulationSeat];
}

const binary: { built?: string } = {};

export function simulatorWorkerArgs(): string[] {
  return simulatorEnvironment().BB_SIM_ENGINE === "typescript" ? [] : [simulator()];
}

export function adoptParentSimulator(): void {
  const executable = process.argv[2];
  if (executable) binary.built = executable;
}

function simulator(): string {
  if (binary.built) return binary.built;
  const folder = path.resolve("rust");
  const target = path.resolve(folder, "target");
  const build = spawnSync("cargo", ["build", "--locked", "--release", "--target-dir", target, "-p", "sim"], {
    cwd: folder,
    env: cargoEnvironment(),
    encoding: "utf8",
  });
  if (build.error) throw build.error;
  if (build.status !== 0) throw new Error(`Could not build the Rust simulator. ${build.stderr}`);
  binary.built = path.resolve(target, "release", process.platform === "win32" ? "sim.exe" : "sim");
  return binary.built;
}

export function simulate(request: Request) {
  const result = spawnSync(simulator(), ["simulate"], {
    input: JSON.stringify(request),
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const exit = result.signal ?? `exit ${String(result.status)}`;
    throw new Error(`Rust simulation failed (${exit}). ${result.stderr || result.stdout}`);
  }
  return parseJson(result.stdout, reply);
}
