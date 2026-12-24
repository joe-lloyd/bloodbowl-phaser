import { Buffer } from "node:buffer";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import {
  GAME_TYPE_LABELS,
  GAME_TYPES,
  type GameType,
} from "../../src/game/variants/gameTypes";
import { errorText } from "../../src/ui/errorText";
import { varietyFileSchema } from "../../scripts/coach/training-loop/varietyFile";
import {
  type GuardRow,
  guardRowSchema,
  type LabResult,
  type Layers,
  type RoundView,
  type TrainingRequest,
  type TrainingView,
} from "../boundary/schemas";
import { currentLayers } from "../catalogue/layers";
import { type Flagged, judgeStep } from "./acceptance";
import { type CandidateStore, weightFileOf } from "./candidates";
import { guardRows } from "./coverageGuard";
import {
  BASELINE,
  type Job,
  type JobContext,
  pairsJob,
  STOP,
  studyJob,
} from "./jobs";
import { readLabResult } from "./labResult";
import { bestStep, type Evidence } from "./landscape";
import { pullRequestText } from "./pullRequest";
import { jobState, progressOf, readText } from "./runFiles";
import { type Processes, stamp } from "./runs";
import {
  along,
  changesOf,
  drawSigns,
  gradientOf,
  moved,
  PERTURBATION,
  unitSchema,
} from "./spsa";
import {
  cachedResult,
  endFile,
  endOf,
  type EndRecord,
  type JobFolder,
  type JobRecord,
  jobsOf,
  type LoopRecord,
  loopsIn,
  type Outcome,
  outcomeOf,
  type Proposal,
  proposalOf,
  resultFile,
  type Round,
  roundsDir,
  roundsOf,
  writeRecord,
} from "./trainingFiles";

interface TrainingArgs {
  dir: string;
  fleet: string;
  candidates: CandidateStore;
  processes: Processes;
  busy: (own: string) => Promise<string | null>;
  now: () => Date;
}

interface Status {
  pause: string | null;
  ticking: boolean;
}

type Ctx = TrainingArgs & { status: Status };

interface At {
  loop: LoopRecord;
  round: Round;
}

interface Plan {
  kind: JobRecord["kind"];
  bucket: string | null;
  seed: number;
  weights: { candidate: Layers; baseline: Layers } | null;
  build: (context: JobContext) => Job;
}

const GRADIENT_SEEDS = { first: 1_800_000_000, stride: 20_000 };
const LAB_SEEDS = { first: 2_000_500_000, stride: 4_000_000 };
const LAST_LAB_SEED = 3_990_000_000;
const UNIT_GAMES = 4;
const FAILURES_IN_A_ROW = 2;
const MOST_STEPS = 8;
const REMEMBERED_ROUNDS = 40;
const WORTH_CONFIRMING = 0.0025;

const encoded = (layers: Layers) =>
  Buffer.from(JSON.stringify(weightFileOf(layers))).toString("base64url");

const points = (value: number) => (value * 100).toFixed(1);

const slug = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-|-$/g, "");

const newest = (ctx: Ctx) => loopsIn(ctx.dir).at(-1) ?? null;

function activeLoop(ctx: Ctx): LoopRecord | null {
  const loop = newest(ctx);
  return loop && endOf(ctx.dir, loop) === null ? loop : null;
}

function gameTypeOf(loop: LoopRecord, round: number): GameType {
  const { gameType } = loop.request;
  if (gameType !== "all") return gameType;
  return GAME_TYPES[(round - 1) % GAME_TYPES.length] ?? "sevens";
}

function currentOf(ctx: Ctx, loop: LoopRecord): Layers {
  const accepted = roundsOf(ctx.dir, loop).flatMap(
    (round) => outcomeOf(round)?.layers ?? []
  );
  return accepted.at(-1) ?? loop.start;
}

const everyRound = (ctx: Ctx) =>
  loopsIn(ctx.dir).flatMap((loop) => roundsOf(ctx.dir, loop));

const nextSeed = (
  used: readonly number[],
  { first, stride }: { first: number; stride: number }
) => Math.max(first - stride, ...used) + stride;

function labSeed(ctx: Ctx): number {
  const used = everyRound(ctx)
    .flatMap((round) => jobsOf(round))
    .filter((job) => job.record.kind !== "gradient")
    .map((job) => job.record.seed);
  const seed = nextSeed(used, LAB_SEEDS);
  if (seed > LAST_LAB_SEED) throw new Error("No fresh lab seeds are left");
  return seed;
}

const gradientSeed = (ctx: Ctx) =>
  nextSeed(
    everyRound(ctx).map((round) => round.record.seed),
    GRADIENT_SEEDS
  );

function finish(
  ctx: Ctx,
  round: Round,
  outcome: Omit<Outcome, "finishedAt">
): void {
  writeRecord(path.join(round.dir, "outcome.json"), {
    ...outcome,
    finishedAt: ctx.now().toISOString(),
  });
}

const failed = (reason: string) =>
  ({ verdict: "failed", reason, candidate: null, layers: null }) as const;

function launchJob(ctx: Ctx, { loop, round }: At, plan: Plan) {
  const index = String(jobsOf(round).length + 1).padStart(2, "0");
  const bucket = plan.bucket === null ? [] : [slug(plan.bucket)];
  const name = [index, plan.kind, ...bucket].join("-");
  const folder = path.join(round.dir, name);
  const id = `${loop.id}-r${String(round.record.round)}-${name}`;
  mkdirSync(folder, { recursive: true });
  if (plan.weights) {
    const { candidate, baseline } = plan.weights;
    writeRecord(path.join(folder, "candidate.json"), weightFileOf(candidate));
    writeRecord(path.join(folder, BASELINE), weightFileOf(baseline));
  }
  const job = plan.build({ id, folder, seed: plan.seed, fleet: ctx.fleet });
  const pid = ctx.processes.launch(folder, job);
  const { kind, seed } = plan;
  const startedAt = ctx.now().toISOString();
  const flags = job.env["BB7_STUDY_FLAGS"] ?? "";
  const baseline = plan.weights?.baseline ?? null;
  const record = { id, kind, bucket: plan.bucket, seed, flags, baseline };
  writeRecord(path.join(folder, "job.json"), { ...record, pid, startedAt });
}

function stopRemote(ctx: Ctx, loop: LoopRecord, job: JobFolder): void {
  const folder = path.join(ctx.dir, loop.id, "cleanup");
  mkdirSync(folder, { recursive: true });
  const env = { FLEET: ctx.fleet };
  ctx.processes.launch(folder, { script: STOP, args: [job.record.id], env });
}

async function mayLaunch(ctx: Ctx, loop: LoopRecord): Promise<boolean> {
  const reason = await ctx.busy(loop.id);
  if (endOf(ctx.dir, loop)) return false;
  ctx.status.pause = reason;
  return reason === null;
}

async function launchGradient(ctx: Ctx, at: At) {
  const { loop, round } = at;
  if (!(await mayLaunch(ctx, loop))) return false;
  const { gameType, center, signs, seed } = round.record;
  const step = (by: number) =>
    encoded(moved(center, { gameType, steps: along(signs, by) }));
  const units = Math.floor(loop.request.games / UNIT_GAMES);
  const pairs = {
    gameType,
    units,
    plus: step(PERTURBATION),
    minus: step(-PERTURBATION),
  };
  launchJob(ctx, at, {
    kind: "gradient",
    bucket: null,
    seed,
    weights: null,
    build: (context) => pairsJob(pairs, context),
  });
  return false;
}

interface LabStep {
  replicate: Flagged | null;
  layers: Layers;
}

async function launchLab(ctx: Ctx, at: At, { replicate, layers }: LabStep) {
  if (!(await mayLaunch(ctx, at.loop))) return false;
  const rosters = replicate?.rosters ?? [];
  const { gameType, center } = at.round.record;
  launchJob(ctx, at, {
    kind: replicate === null ? "confirm" : "replicate",
    bucket: replicate?.id ?? null,
    seed: labSeed(ctx),
    weights: { candidate: layers, baseline: center },
    build: (context) => studyJob(gameType, rosters, context),
  });
  return false;
}

function measuredBy(
  { record }: Round,
  { change, error }: Proposal["gradient"]
): Evidence {
  const { center, gameType, signs, perturbation } = record;
  const to = (by: number) =>
    moved(center, { gameType, steps: along(signs, by) });
  return {
    from: to(-perturbation),
    to: to(perturbation),
    gain: change / 2,
    error: error / 2,
  };
}

const confirmOf = (round: Round) =>
  jobsOf(round).find((job) => job.record.kind === "confirm");

const shippedIn = ({ request, start }: LoopRecord) =>
  request.from === null ? start : currentLayers();

function learntFrom(round: Round, shipped: Layers): Evidence[] {
  const proposal = proposalOf(round);
  if (!proposal) return [];
  const confirm = confirmOf(round);
  const measured = measuredBy(round, proposal.gradient);
  if (!confirm || !proposal.layers) return [measured];
  const studied = cachedResult(confirm);
  if (!studied) return [measured];
  const { value: gain, low, high } = studied.pooled;
  const error = (high - low) / (2 * 1.96);
  const from = confirm.record.baseline ?? shipped;
  return [measured, { from, to: proposal.layers, gain, error }];
}

function remembered(ctx: Ctx, gameType: GameType): Evidence[] {
  return loopsIn(ctx.dir)
    .flatMap((loop) =>
      roundsOf(ctx.dir, loop).map((round) => ({ loop, round }))
    )
    .filter(({ round }) => round.record.gameType === gameType)
    .slice(-REMEMBERED_ROUNDS)
    .flatMap(({ loop, round }) => learntFrom(round, shippedIn(loop)))
    .filter(({ error }) => error > 0);
}

function propose(ctx: Ctx, round: Round, gradient: JobFolder): Proposal {
  const lines = readFileSync(path.join(gradient.dir, "pairs.jsonl"), "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "");
  const measured = gradientOf(lines.map((line) => parseJson(line, unitSchema)));
  const { center, gameType } = round.record;
  const known = remembered(ctx, gameType);
  if (measured.error > 0) known.push(measuredBy(round, measured));
  const { layers, gain } = bestStep(center, gameType, known);
  const worth = gain >= WORTH_CONFIRMING;
  const proposal = { gradient: measured, layers: worth ? layers : null, gain };
  writeRecord(path.join(round.dir, "proposal.json"), proposal);
  return proposal;
}

function noStep(ctx: Ctx, round: Round, { gain }: Proposal): true {
  finish(ctx, round, {
    verdict: "no step",
    reason: `The best step the rounds so far point to should gain ${points(gain ?? 0)} points share, too little to confirm.`,
    candidate: null,
    layers: null,
  });
  return true;
}

function labResultOf(job: JobFolder, gameType: GameType): LabResult {
  const cached = cachedResult(job);
  if (cached) return cached;
  const result = readLabResult(path.join(job.dir, "report"), "study", gameType);
  writeRecord(resultFile(job), result);
  return result;
}

const guardFile = (confirm: JobFolder) => path.join(confirm.dir, "guard.json");

function cachedGuard(confirm: JobFolder): GuardRow[] {
  const text = readText(guardFile(confirm));
  return text === null ? [] : parseJson(text, z.array(guardRowSchema));
}

function guardOf(confirm: JobFolder): GuardRow[] {
  if (existsSync(guardFile(confirm))) return cachedGuard(confirm);
  const file = path.join(confirm.dir, "report", "variety.json");
  const rows = guardRows(
    parseJson(readFileSync(file, "utf8"), varietyFileSchema)
  );
  writeRecord(guardFile(confirm), rows);
  return rows;
}

function accept(
  ctx: Ctx,
  { loop, round }: At,
  step: LabStep & { reason: string }
) {
  const { round: n, gameType } = round.record;
  const saved = ctx.candidates.save({
    name: `Loop ${loop.id.replace(/^loop-/, "")} round ${String(n)}`,
    note: `${GAME_TYPE_LABELS[gameType]} round ${String(n)} of training loop ${loop.id}. ${step.reason}`,
    layers: step.layers,
  });
  finish(ctx, round, {
    verdict: "accepted",
    reason: step.reason,
    candidate: saved.id,
    layers: step.layers,
  });
}

interface Judging {
  confirm: JobFolder;
  jobs: readonly JobFolder[];
  layers: Layers;
}

async function judgeRound(
  ctx: Ctx,
  at: At,
  { confirm, jobs, layers }: Judging
): Promise<boolean> {
  const { gameType } = at.round.record;
  const replications = jobs
    .filter((job) => job.record.kind === "replicate")
    .map((job) => ({
      bucket: job.record.bucket ?? "",
      result: labResultOf(job, gameType),
    }));
  const confirmation = labResultOf(confirm, gameType);
  const verdict = judgeStep({
    confirmation,
    guard: guardOf(confirm),
    replications,
  });
  switch (verdict.kind) {
    case "replicate":
      return launchLab(ctx, at, { replicate: verdict.bucket, layers });
    case "reject":
      finish(ctx, at.round, {
        verdict: "rejected",
        reason: verdict.reason,
        candidate: null,
        layers: null,
      });
      return true;
    case "accept":
      accept(ctx, at, { replicate: null, layers, reason: verdict.reason });
      return true;
  }
}

async function nextStep(ctx: Ctx, at: At) {
  const { round } = at;
  const jobs = jobsOf(round);
  const gradient = jobs.find((job) => job.record.kind === "gradient");
  if (!gradient) return launchGradient(ctx, at);
  const proposal = proposalOf(round) ?? propose(ctx, round, gradient);
  if (proposal.layers === null) return noStep(ctx, round, proposal);
  const confirm = jobs.find((job) => job.record.kind === "confirm");
  const { layers } = proposal;
  if (!confirm) return launchLab(ctx, at, { replicate: null, layers });
  return judgeRound(ctx, at, { confirm, jobs, layers });
}

function lastLine(job: JobFolder): string {
  const log = readText(path.join(job.dir, "log")) ?? "";
  return log.trim().split("\n").at(-1) ?? "";
}

async function advanceRound(ctx: Ctx, at: At) {
  const { loop, round } = at;
  const job = jobsOf(round).at(-1);
  if (!job) return nextStep(ctx, at);
  const alive = () => ctx.processes.alive(job.record.pid);
  switch (jobState(job.dir, alive)) {
    case "running":
      return false;
    case "died":
      stopRemote(ctx, loop, job);
      rmSync(round.dir, { recursive: true, force: true });
      return true;
    case "failed":
      stopRemote(ctx, loop, job);
      finish(
        ctx,
        round,
        failed(`The ${job.record.kind} job failed: ${lastLine(job)}`)
      );
      return true;
    case "finished":
      return nextStep(ctx, at);
  }
}

function endingOf(loop: LoopRecord, outcomes: readonly Outcome[]) {
  const { rounds } = loop.request;
  if (rounds !== null && outcomes.length >= rounds)
    return {
      kind: "finished",
      reason: `Played ${String(rounds)} of ${String(rounds)} rounds.`,
    } as const;
  const last = outcomes.slice(-FAILURES_IN_A_ROW);
  if (
    last.length < FAILURES_IN_A_ROW ||
    last.some((o) => o.verdict !== "failed")
  )
    return null;
  const reason = last.at(-1)?.reason ?? "";
  return {
    kind: "stopped",
    reason: `Two rounds in a row failed. ${reason}`,
  } as const;
}

function newRound(ctx: Ctx, loop: LoopRecord, number: number): void {
  const gameType = gameTypeOf(loop, number);
  const seed = gradientSeed(ctx);
  const dir = path.join(
    roundsDir(ctx.dir, loop),
    String(number).padStart(3, "0")
  );
  mkdirSync(dir, { recursive: true });
  writeRecord(path.join(dir, "round.json"), {
    round: number,
    gameType,
    startedAt: ctx.now().toISOString(),
    center: currentOf(ctx, loop),
    signs: drawSigns(seed),
    perturbation: PERTURBATION,
    seed,
  });
}

async function advance(ctx: Ctx): Promise<boolean> {
  const loop = activeLoop(ctx);
  if (!loop) return false;
  const rounds = roundsOf(ctx.dir, loop);
  const round = rounds.at(-1);
  if (round && !outcomeOf(round)) {
    try {
      return await advanceRound(ctx, { loop, round });
    } catch (error: unknown) {
      finish(ctx, round, failed(errorText(error)));
      return true;
    }
  }
  const ending = endingOf(
    loop,
    rounds.flatMap((r) => outcomeOf(r) ?? [])
  );
  if (ending)
    writeRecord(endFile(ctx.dir, loop), {
      at: ctx.now().toISOString(),
      ...ending,
    });
  else newRound(ctx, loop, rounds.length + 1);
  return ending === null;
}

async function tick(ctx: Ctx): Promise<void> {
  if (ctx.status.ticking) return;
  ctx.status.ticking = true;
  try {
    let steps = 0;
    while (steps < MOST_STEPS && (await advance(ctx))) steps++;
  } finally {
    ctx.status.ticking = false;
  }
}

function roundState(
  round: Round,
  outcome: Outcome | null,
  ended: boolean
): RoundView["state"] {
  if (outcome) return outcome.verdict;
  if (ended) return "stopped";
  switch (jobsOf(round).at(-1)?.record.kind) {
    case "confirm":
      return "confirming";
    case "replicate":
      return "replicating";
    case "gradient":
    case undefined:
      return "playing";
  }
}

function progressFor(ctx: Ctx, round: Round, outcome: Outcome | null) {
  const job = jobsOf(round).at(-1);
  if (outcome || !job) return null;
  const alive = () => ctx.processes.alive(job.record.pid);
  if (jobState(job.dir, alive) !== "running") return null;
  const { done, total } = progressOf(
    readText(path.join(job.dir, "log")) ?? "",
    ["job"]
  );
  return { done, total };
}

function evidenceOf(round: Round) {
  const jobs = jobsOf(round);
  const confirm = jobs.find((job) => job.record.kind === "confirm");
  return {
    seeds: {
      gradient: round.record.seed,
      confirmation: confirm?.record.seed ?? null,
      flags: confirm?.record.flags ?? "",
    },
    scorecard: confirm ? cachedResult(confirm) : null,
    replications: jobs
      .filter((job) => job.record.kind === "replicate")
      .map((job) => ({
        bucket: job.record.bucket ?? "",
        result: cachedResult(job),
      })),
    guard: confirm ? cachedGuard(confirm) : [],
  };
}

function proposedBy(round: Round) {
  const proposal = proposalOf(round);
  if (!proposal) return { gradient: null, expected: null, changes: [] };
  const { gradient, gain: expected, layers } = proposal;
  const { center, gameType } = round.record;
  const changes = layers ? changesOf(center, layers, gameType) : [];
  return { gradient, expected, changes };
}

function roundView(ctx: Ctx, round: Round, ended: boolean): RoundView {
  const outcome = outcomeOf(round);
  const { round: number, gameType, startedAt } = round.record;
  return {
    round: number,
    gameType,
    startedAt,
    state: roundState(round, outcome, ended),
    progress: progressFor(ctx, round, outcome),
    ...proposedBy(round),
    ...evidenceOf(round),
    reason: outcome?.reason ?? "",
    candidate: outcome?.candidate ?? null,
  };
}

function loopState(ended: EndRecord | null, pause: string | null) {
  if (ended) return ended.kind;
  return pause === null ? "running" : "paused";
}

function view(ctx: Ctx): TrainingView {
  const loop = newest(ctx);
  if (!loop) return { state: "idle", loop: null, pause: null, rounds: [] };
  const ended = endOf(ctx.dir, loop);
  const rounds = roundsOf(ctx.dir, loop).map((round) =>
    roundView(ctx, round, ended !== null)
  );
  return {
    state: loopState(ended, ctx.status.pause),
    loop: {
      id: loop.id,
      request: loop.request,
      startedAt: loop.startedAt,
      ended: ended && { at: ended.at, reason: ended.reason },
    },
    pause: ended ? null : ctx.status.pause,
    rounds: rounds.reverse(),
  };
}

function loopId(ctx: Ctx): string {
  const base = `loop-${stamp(ctx.now())}`;
  let id = base;
  for (let n = 2; existsSync(path.join(ctx.dir, id)); n++)
    id = `${base}-${String(n)}`;
  return id;
}

function start(ctx: Ctx, request: TrainingRequest): TrainingView {
  if (activeLoop(ctx))
    throw new Error("The training loop is already running. Stop it first.");
  const layers =
    request.from === null
      ? currentLayers()
      : ctx.candidates.get(request.from).layers;
  const id = loopId(ctx);
  mkdirSync(path.join(ctx.dir, id, "rounds"), { recursive: true });
  const startedAt = ctx.now().toISOString();
  writeRecord(path.join(ctx.dir, id, "loop.json"), {
    id,
    request,
    startedAt,
    start: layers,
  });
  ctx.status.pause = null;
  return view(ctx);
}

function stop(ctx: Ctx): TrainingView {
  const loop = activeLoop(ctx);
  if (!loop) throw new Error("The training loop is not running.");
  const at = ctx.now().toISOString();
  writeRecord(endFile(ctx.dir, loop), {
    at,
    kind: "stopped",
    reason: "Stopped by request.",
  });
  const job = roundsOf(ctx.dir, loop)
    .flatMap((round) => jobsOf(round))
    .find(
      (folder) =>
        jobState(folder.dir, () => ctx.processes.alive(folder.record.pid)) ===
        "running"
    );
  if (job) {
    ctx.processes.stop(job.record.pid);
    stopRemote(ctx, loop, job);
  }
  return view(ctx);
}

function pullRequest(ctx: Ctx, id: string) {
  const candidate = ctx.candidates.get(id);
  for (const loop of loopsIn(ctx.dir)) {
    const rounds = roundsOf(ctx.dir, loop);
    const at = rounds.findIndex((round) => outcomeOf(round)?.candidate === id);
    if (at === -1) continue;
    const keptLayers = rounds[at] && outcomeOf(rounds[at])?.layers;
    if (!isDeepStrictEqual(candidate.layers, keptLayers))
      throw new Error(
        `${candidate.name} changed after the loop kept it, so the round's evidence is for other weights. Save the edit under a new name and run a study for it.`
      );
    const kept = rounds
      .slice(0, at + 1)
      .filter((round) => outcomeOf(round)?.verdict === "accepted")
      .map((round) => ({
        ...roundView(ctx, round, true),
        baseline: confirmOf(round)?.record.baseline ?? null,
      }));
    return pullRequestText({ candidate, loop: loop.id, rounds: kept });
  }
  throw new Error(`The training loop did not keep ${id}`);
}

export function trainingStore(args: TrainingArgs) {
  mkdirSync(args.dir, { recursive: true });
  const ctx: Ctx = { ...args, status: { pause: null, ticking: false } };
  return {
    start: (request: TrainingRequest) => start(ctx, request),
    stop: () => stop(ctx),
    get: () => view(ctx),
    pullRequest: (id: string) => pullRequest(ctx, id),
    tick: () => tick(ctx),
  };
}

export type TrainingStore = ReturnType<typeof trainingStore>;
