import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { type Team } from "./describe";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "buckets.py");
const labelsSchema = z.string().array().array();

export function bucketsOf(teams: readonly Team[]): string[][] {
  const run = spawnSync("python3", [SCRIPT], { input: JSON.stringify(teams), encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`buckets.py failed: ${run.stderr}`);
  return parseJson(run.stdout, labelsSchema);
}
