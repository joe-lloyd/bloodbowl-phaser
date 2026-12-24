import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { processPool } from "../policy-study/pool";
import { gunzipSync, gzipSync } from "node:zlib";
import { isDeepStrictEqual } from "node:util";
import { policySourceDigest, treeDigest } from "../policy-study/fingerprint";
import { replayStudyTrace } from "../catalogue-study/replay";
import type { PolicyJob } from "../policy-study/schedule";
import { DEFAULT_WEIGHTS } from "../../../src/simulation/ai/weights";
import type { LabJob } from "../../../src/boundary/labManifest";
import { isEntry, serveJobs } from "./lab";

interface Inputs {
  sourceDigest: string;
  baselineDigest: string;
  revision: string;
  node?: string;
  runtime?: string;
  opponent?: string;
  jobs: PolicyJob[];
  variants: unknown[];
  candidate?: string;
  candidateWeights?: unknown;
  candidateRosters?: unknown;
  candidateGameTypes?: unknown;
  baselineWeights?: unknown;
  hardSamples?: number | null;
  handOverCut?: unknown;
  candidateHardSamples?: number;
  apothecaries?: boolean;
}
const atomic = (file: string, data: unknown) => {
  writeFileSync(file + ".tmp", JSON.stringify(data));
  renameSync(file + ".tmp", file);
};

const policiesOf = (m: Inputs) => ({
  baseline: m.baselineWeights ?? null,
  kind: m.candidate ?? "planner",
  weights: m.candidateWeights ?? DEFAULT_WEIGHTS,
  rosters: m.candidateRosters ?? {},
  gameTypes: m.candidateGameTypes ?? {},
  hardSamples: m.hardSamples ?? null,
  handOverCut: m.handOverCut ?? null,
  candidateHardSamples: m.candidateHardSamples ?? null,
});
const sameInput = (a: Inputs, b: Inputs) =>
  a.node === b.node &&
  (a.runtime ?? "tsx") === (b.runtime ?? "tsx") &&
  a.baselineDigest === b.baselineDigest &&
  a.opponent === b.opponent &&
  isDeepStrictEqual(policiesOf(a), policiesOf(b)) &&
  isDeepStrictEqual(a.jobs, b.jobs) &&
  a.apothecaries === b.apothecaries &&
  isDeepStrictEqual(a.variants, b.variants);

export function validateRecovery(
  old: Inputs,
  current: Inputs,
  oldSource: string,
  currentSource: string
): string {
  if (policySourceDigest(oldSource, true) !== old.sourceDigest)
    throw new Error("Recovery source differs from original manifest");
  const policyDigest = treeDigest(currentSource, ["src"]);
  if (treeDigest(oldSource, ["src"]) !== policyDigest)
    throw new Error("Recovery cannot reuse changed engine or AI code");
  for (const file of [
    "package.json",
    "pnpm-lock.yaml",
    "scripts/coach/policy-study/run.ts",
    "scripts/coach/policy-study/candidate.ts",
    "scripts/coach/policy-lab/teams.ts",
    "scripts/coach/policy-lab/evidence.ts",
    "scripts/coach/advanced-study/teams.ts",
    "scripts/coach/catalogue-study/play.ts",
  ]) {
    if (
      !readFileSync(path.join(oldSource, file)).equals(
        readFileSync(path.join(currentSource, file))
      )
    )
      throw new Error("Recovery cannot reuse changed gameplay input: " + file);
  }
  if (!sameInput(old, current))
    throw new Error(
      "Recovery requires identical runtime, candidate weights, builds, schedule and frozen opponent"
    );
  return policyDigest;
}

async function recoverGame(
  job: LabJob,
  oldRun: string,
  out: string,
  previous: Inputs
) {
  const oldFile = path.join(oldRun, "games", job.id + ".json"),
    newFile = path.join(out, "games", job.id + ".json");
  if (!existsSync(oldFile) || existsSync(newFile)) return;
  const result = JSON.parse(readFileSync(oldFile, "utf8"));
  if (
    !result.verifiedHash ||
    Object.entries(job).some(([k, v]) => !isDeepStrictEqual(result[k], v))
  )
    throw new Error("Invalid recovery game: " + job.id);
  const oldTrace = path.join(oldRun, "traces", job.id + ".json.gz");
  const replay = await replayStudyTrace(oldTrace);
  if (replay.hash !== result.verifiedHash)
    throw new Error("Recovery replay differs from verified game: " + job.id);
  const lineage = {
    revision: previous.revision,
    sourceDigest: previous.sourceDigest,
    traceSha256: createHash("sha256")
      .update(readFileSync(oldTrace))
      .digest("hex"),
  };
  const trace = JSON.parse(gunzipSync(readFileSync(oldTrace)).toString());
  const observations = {
    ...replay.observations,
    offered: result.offered,
    selected: result.selected,
  };
  writeFileSync(
    path.join(out, "traces", job.id + ".json.gz"),
    gzipSync(JSON.stringify({ ...trace, observations, recoveredFrom: lineage }))
  );
  atomic(newFile, {
    ...result,
    ...observations,
    verifiedHash: replay.hash,
    recoveredFrom: lineage,
  });
}

export async function recoverVerifiedGames(
  oldRun: string,
  oldSource: string,
  currentSource: string,
  out: string,
  current: Inputs
) {
  if (!oldSource || oldSource === currentSource)
    throw new Error("--reuse-source must name the archived acquisition source");
  const previous = JSON.parse(
    readFileSync(path.join(oldRun, "manifest.json"), "utf8")
  ) as Inputs;
  const policyDigest = validateRecovery(
    previous,
    current,
    oldSource,
    currentSource
  );
  mkdirSync(path.join(out, "traces"), { recursive: true });
  const pending = current.jobs.filter(
    (job) =>
      existsSync(path.join(oldRun, "games", job.id + ".json")) &&
      !existsSync(path.join(out, "games", job.id + ".json"))
  );
  await processPool(
    { entry: fileURLToPath(import.meta.url), args: [oldRun, out] },
    pending,
    8
  );
  const reused = current.jobs.filter((job) => {
    const file = path.join(out, "games", job.id + ".json");
    return (
      existsSync(file) &&
      JSON.parse(readFileSync(file, "utf8")).recoveredFrom?.sourceDigest ===
        previous.sourceDigest
    );
  }).length;
  const receipt = {
    fromRevision: previous.revision,
    fromSourceDigest: previous.sourceDigest,
    policyDigest,
    reused,
    scheduled: current.jobs.length,
    scope:
      "Engine and AI source, locked dependencies, builds, schedule and frozen opponent are identical. Only verified command recordings were reused. Gameplay observations were regenerated from live engine events; original decision counters and timings retain their acquisition provenance.",
  };
  atomic(path.join(out, "recovery.json"), receipt);
  console.log(JSON.stringify(receipt));
}

if (isEntry(import.meta.url) && process.argv.includes("--worker")) {
  const [oldRun, out] = process.argv.slice(2);
  if (oldRun === undefined || out === undefined)
    throw new Error("Usage: recover.ts <old run> <out> --worker");
  const previous = JSON.parse(
    readFileSync(path.join(oldRun, "manifest.json"), "utf8")
  ) as Inputs;
  serveJobs((job) => recoverGame(job, oldRun, out, previous));
}
