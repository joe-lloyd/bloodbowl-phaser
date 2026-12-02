import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import {
  type LabKind,
  type LabRequest,
  RUN_ID,
  type RunDetail,
  type RunRequest,
  runRequestSchema,
  type RunResult,
  runResultSchema,
  type RunSummary,
} from "../boundary/schemas";
import { candidateFile, type CandidateStore } from "./candidates";
import {
  BENCH_SEED,
  COVERAGE_SEED,
  type Job,
  jobFor,
  labGameType,
  resultStage,
  stagesOf,
  STOP,
} from "./jobs";
import { judge, type JudgedRun, readLabResult } from "./labResult";
import {
  benchResult,
  coverageMatches,
  jobState,
  progressOf,
  readText,
} from "./runFiles";

export interface Processes {
  launch: (folder: string, job: Job) => number;
  alive: (pid: number) => boolean;
  stop: (pid: number) => void;
}

interface Runs {
  dir: string;
  data: string;
  fleet: string;
  candidates: CandidateStore;
  processes: Processes;
  now: () => Date;
}

const FRESH = { first: 2_000_000_000, stride: 4_000_000, last: 3_990_000_000 };
const LOG_LINES = 40;
const LAB_KINDS: readonly string[] = [
  "pilot",
  "full",
  "study",
] satisfies LabKind[];

const recordSchema = z.object({
  id: z.string().regex(RUN_ID),
  request: runRequestSchema,
  candidateName: z.string().nullable(),
  digest: z.string().nullable(),
  seed: z.number().nullable(),
  startedAt: z.string(),
  pid: z.number(),
});
type RunRecord = z.infer<typeof recordSchema>;

const isLab = (request: RunRequest): request is LabRequest =>
  LAB_KINDS.includes(request.kind);

const digestOf = (text: string) =>
  createHash("sha256").update(text).digest("hex");

export const stamp = (date: Date) =>
  date.toISOString().replaceAll(/[-:]/g, "").replace("T", "-").slice(0, 15);

const fileOf = (runs: Runs, id: string, name = "") =>
  path.join(runs.dir, id, name);

function recordOf(runs: Runs, id: string): RunRecord {
  const text = RUN_ID.test(id) ? readText(fileOf(runs, id, "run.json")) : null;
  if (text === null) throw new Error(`No run called ${id}`);
  return parseJson(text, recordSchema);
}

function records(runs: Runs): RunRecord[] {
  return readdirSync(runs.dir)
    .filter((id) => RUN_ID.test(id) && existsSync(fileOf(runs, id, "run.json")))
    .map((id) => recordOf(runs, id))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

function stateOf(runs: Runs, { id, pid }: RunRecord): RunSummary["state"] {
  const state = jobState(fileOf(runs, id), () => runs.processes.alive(pid));
  if (state === "finished") return "finished";
  if (existsSync(fileOf(runs, id, "cancelled"))) return "cancelled";
  return state === "running" ? "running" : "failed";
}

function summaryOf(runs: Runs, run: RunRecord): RunSummary {
  const log = readText(fileOf(runs, run.id, "log")) ?? "";
  return {
    id: run.id,
    request: run.request,
    candidateName: run.candidateName,
    seed: run.seed,
    startedAt: run.startedAt,
    state: stateOf(runs, run),
    progress: progressOf(log, stagesOf(run.request)),
  };
}

function computeResult(runs: Runs, { id, request }: RunRecord): RunResult {
  if (isLab(request))
    return readLabResult(
      fileOf(runs, id, "report"),
      resultStage(request.kind),
      labGameType(request)
    );
  if (request.kind === "coverage") {
    const file = fileOf(runs, id, "coverage.json");
    const matches = coverageMatches(file, request.gameType);
    return { kind: "coverage", gameType: request.gameType, matches };
  }
  return benchResult(fileOf(runs, id, "bench.json"));
}

function resultOf(runs: Runs, run: RunRecord): RunResult {
  const file = fileOf(runs, run.id, "result.json");
  const cached = readText(file);
  if (cached !== null) return parseJson(cached, runResultSchema);
  const result = computeResult(runs, run);
  writeFileSync(file, JSON.stringify(result));
  return result;
}

function getRun(runs: Runs, id: string): RunDetail {
  const run = recordOf(runs, id);
  const summary = summaryOf(runs, run);
  const text = readText(fileOf(runs, id, "log")) ?? "";
  const log = text
    .split("\n")
    .filter((line) => line !== "")
    .slice(-LOG_LINES);
  if (summary.state !== "finished") return { ...summary, log, result: null };
  try {
    return { ...summary, log, result: resultOf(runs, run) };
  } catch (error: unknown) {
    const failed = [...log, String(error)];
    return { ...summary, state: "failed", log: failed, result: null };
  }
}

function newId(runs: Runs, kind: string): string {
  const base = `${kind}-${stamp(runs.now())}`;
  let id = base;
  for (let n = 2; existsSync(fileOf(runs, id)); n++)
    id = `${base}-${String(n)}`;
  return id;
}

function seedFor(runs: Runs, request: RunRequest): number | null {
  switch (request.kind) {
    case "pilot":
      return null;
    case "coverage":
      return COVERAGE_SEED;
    case "bench":
      return BENCH_SEED;
    case "full":
    case "study":
      break;
  }
  const used = records(runs).flatMap(({ seed }) => seed ?? []);
  const seed = Math.max(FRESH.first - FRESH.stride, ...used) + FRESH.stride;
  if (seed > FRESH.last) throw new Error("No fresh lab seeds are left");
  return seed;
}

function candidateOf(runs: Runs, id: string) {
  const { name } = runs.candidates.get(id);
  return { name, file: readFileSync(candidateFile(runs.data, id), "utf8") };
}

function startRun(runs: Runs, request: RunRequest): RunDetail {
  const weights = isLab(request) ? candidateOf(runs, request.candidate) : null;
  const id = newId(runs, request.kind);
  const folder = fileOf(runs, id);
  mkdirSync(folder, { recursive: true });
  if (weights) writeFileSync(path.join(folder, "candidate.json"), weights.file);
  try {
    const seed = seedFor(runs, request);
    const job = jobFor(request, { id, folder, seed, fleet: runs.fleet });
    const run: RunRecord = {
      id,
      request,
      candidateName: weights?.name ?? null,
      digest: weights ? digestOf(weights.file) : null,
      seed,
      startedAt: runs.now().toISOString(),
      pid: runs.processes.launch(folder, job),
    };
    writeFileSync(path.join(folder, "run.json"), JSON.stringify(run, null, 2));
  } catch (error: unknown) {
    rmSync(folder, { recursive: true, force: true });
    throw error;
  }
  return getRun(runs, id);
}

function cancelRun(runs: Runs, id: string): RunDetail {
  const run = recordOf(runs, id);
  if (stateOf(runs, run) !== "running") throw new Error(`${id} is not running`);
  writeFileSync(fileOf(runs, id, "cancelled"), runs.now().toISOString());
  runs.processes.stop(run.pid);
  const stop = { script: STOP, args: [id], env: { FLEET: runs.fleet } };
  runs.processes.launch(fileOf(runs, id), stop);
  return getRun(runs, id);
}

function judgedRun(runs: Runs, run: RunRecord): JudgedRun[] {
  const { request } = run;
  if (!isLab(request)) return [];
  return [
    {
      id: run.id,
      kind: request.kind,
      startedAt: run.startedAt,
      folder: fileOf(runs, run.id, "report"),
      gameType: labGameType(request),
      replicates:
        request.kind === "study" ? (request.replicates ?? null) : null,
      finished: stateOf(runs, run) === "finished",
    },
  ];
}

function judgeCandidate(runs: Runs, candidate: string) {
  const digest = digestOf(candidateOf(runs, candidate).file);
  const mine = records(runs).filter(
    ({ request, digest: ran }) =>
      isLab(request) && request.candidate === candidate && ran === digest
  );
  return judge(
    candidate,
    mine.flatMap((run) => judgedRun(runs, run))
  );
}

export function runStore(runs: Runs) {
  mkdirSync(runs.dir, { recursive: true });
  return {
    list: () => records(runs).map((run) => summaryOf(runs, run)),
    get: (id: string) => getRun(runs, id),
    start: (request: RunRequest) => startRun(runs, request),
    cancel: (id: string) => cancelRun(runs, id),
    judge: (candidate: string) => judgeCandidate(runs, candidate),
  };
}

export type RunStore = ReturnType<typeof runStore>;
