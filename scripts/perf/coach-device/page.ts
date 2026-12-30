import { coachFor } from "../../../src/simulation/ai/difficulty";
import { BUDGETS } from "../../../src/simulation/ai/search";
import type { SearchReply, SearchRequest } from "../../../src/simulation/ai/searchJobs";
import type { Coach, CoachContext } from "../../../src/simulation/coach";
import { runMatch } from "../../../src/simulation/runMatch";
import { GamePhase } from "../../../src/types/GameState";
import type { CellPlan, CellProgress, CoachDevice, DecisionKind, DecisionRow, Fixture, RustTiming } from "./protocol";

interface RoundTally {
  seeds: Set<number>;
  jobs: number;
  scored: number;
}

interface Watch {
  rounds: RoundTally[];
  requests: Map<number, { round: RoundTally; deadlineAt: number | undefined }>;
  batchOpen: boolean;
  skipped: number;
  lateReplies: number;
  deadlineAt: number | undefined;
}

interface PageState {
  watch: Watch | null;
  workersStarted: number;
  declarations: number;
  progress: CellProgress;
}

const idle = (): CellProgress => ({
  rows: [],
  done: true,
  error: null,
  workersStarted: 0,
  games: 0,
  visibility: document.visibilityState,
});

const state: PageState = { watch: null, workersStarted: 0, declarations: 0, progress: idle() };

function openRound(watch: Watch): RoundTally {
  const last = watch.rounds.at(-1);
  if (watch.batchOpen && last) return last;
  const round: RoundTally = { seeds: new Set(), jobs: 0, scored: 0 };
  watch.rounds.push(round);
  watch.batchOpen = true;
  queueMicrotask(() => {
    watch.batchOpen = false;
  });
  return round;
}

function noteRequest(request: SearchRequest): void {
  const { watch } = state;
  if (!watch) return;
  const round = openRound(watch);
  for (const job of request.jobs) round.seeds.add(job.seed);
  round.jobs += request.jobs.length;
  watch.requests.set(request.id, { round, deadlineAt: request.deadlineAt });
  watch.deadlineAt ??= request.deadlineAt;
}

function noteReply(reply: SearchReply): void {
  const asked = state.watch?.requests.get(reply.id);
  if (!state.watch || !asked) return;
  const scored = reply.scores.filter((score) => score !== null).length;
  asked.round.scored += scored;
  state.watch.skipped += reply.scores.length - scored;
  if (asked.deadlineAt !== undefined && Date.now() > asked.deadlineAt) state.watch.lateReplies++;
}

const isSearchRequest = (message: unknown): message is SearchRequest =>
  typeof message === "object" && message !== null && "jobs" in message && Array.isArray(message.jobs);

class CountedWorker extends Worker {
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options);
    state.workersStarted++;
    this.addEventListener("message", ({ data }: MessageEvent<SearchReply>) => {
      noteReply(data);
    });
  }

  override postMessage(message: unknown, second?: Transferable[] | StructuredSerializeOptions): void {
    if (isSearchRequest(message)) noteRequest(message);
    super.postMessage(message, Array.isArray(second) ? { transfer: second } : second);
  }
}

Object.defineProperty(globalThis, "Worker", { value: CountedWorker, configurable: true, writable: true });

function kindOf({ game, point }: CoachContext): DecisionKind {
  const declaring =
    point.phase === GamePhase.PLAY && !point.pending && !game.ctx.gameService.getState().activePlayer;
  return declaring ? "declaration" : "answer";
}

type RowStart = Pick<DecisionRow, "cell" | "game" | "seed" | "gameType" | "rosters" | "kind">;

function rowFrom(start: RowStart, watch: Watch, ms: number): DecisionRow {
  const first = watch.rounds[0];
  const endedAt = Date.now();
  const pastDeadline = watch.deadlineAt !== undefined && endedAt >= watch.deadlineAt;
  return {
    ...start,
    ms,
    cut: pastDeadline || watch.skipped > 0 || watch.lateReplies > 0,
    rounds: watch.rounds.length,
    firstRoundSeeds: first?.seeds.size ?? 0,
    firstRoundOptions: first?.seeds.size ? first.jobs / first.seeds.size : 0,
    firstRoundScored: first?.scored ?? 0,
    skipped: watch.skipped,
    lateReplies: watch.lateReplies,
    endedAt,
  };
}

class CellFull extends Error {}

function record(row: DecisionRow): void {
  state.progress.rows.push(row);
  if (row.kind === "declaration") state.declarations++;
}

function compare(worker: Worker, context: CoachContext, seed: number): Promise<RustTiming> {
  const text = JSON.stringify(context.game.matchSave());
  return new Promise((resolve, reject) => {
    const listeners = new AbortController();
    const { signal } = listeners;
    worker.addEventListener("message", ({ data }: MessageEvent<RustTiming | string>) => {
      listeners.abort();
      if (typeof data === "string") reject(new Error(data));
      else resolve(data);
    }, { signal });
    worker.addEventListener("error", (error) => {
      listeners.abort();
      reject(new Error(error.message));
    }, { signal });
    worker.postMessage({ text, seed, teamId: context.point.teamId });
  });
}

function watched(
  inner: Coach,
  base: Omit<RowStart, "kind">,
  { declarations, worker }: { declarations: number; worker: Worker | undefined }
): Coach {
  return {
    name: inner.name,
    async choose(context) {
      if (state.declarations >= declarations) throw new CellFull("cell full");
      const kind = kindOf(context);
      const watch: Watch = {
        rounds: [],
        requests: new Map(),
        batchOpen: false,
        skipped: 0,
        lateReplies: 0,
        deadlineAt: undefined,
      };
      state.watch = watch;
      const started = performance.now();
      let choice;
      try {
        choice = await inner.choose(context);
      } finally {
        state.watch = null;
      }
      if (watch.rounds.length > 0) {
        const row = rowFrom({ ...base, kind }, watch, performance.now() - started);
        if (worker && kind === "declaration")
          row.rust = await compare(worker, context, base.seed + state.declarations);
        record(row);
      }
      return choice;
    },
  };
}

function fixtureFor(cell: CellPlan, game: number): Fixture {
  const fixture = cell.fixtures[game % cell.fixtures.length] ?? cell.fixtures[0];
  if (!fixture) throw new RangeError(`cell ${cell.name} has no fixtures`);
  return { ...fixture, seed: fixture.seed + 1000 * Math.floor(game / cell.fixtures.length) };
}

async function playGame(cell: CellPlan, game: number, worker?: Worker): Promise<void> {
  const fixture = fixtureFor(cell, game);
  const hard = coachFor("hard");
  const base = { cell: cell.name, game, seed: fixture.seed, gameType: fixture.gameType, rosters: fixture.rosters };
  const searching = watched(hard, base, { declarations: cell.declarations, worker });
  const standard = coachFor("standard");
  const coaches: [Coach, Coach] = game % 2 === 0 ? [searching, standard] : [standard, searching];
  try {
    await runMatch({ seed: fixture.seed, rosters: fixture.rosters, gameType: fixture.gameType, coaches });
  } catch (error) {
    if (!(error instanceof CellFull)) throw error;
  } finally {
    hard.close?.();
  }
}

async function runCell(cell: CellPlan): Promise<void> {
  const worker = cell.compareRust
    ? new Worker(new URL("rustWorker.ts", import.meta.url), { type: "module" })
    : undefined;
  const original = { ...BUDGETS.hard };
  Object.assign(BUDGETS.hard, { samples: cell.samples });
  try {
    for (let game = 0; state.declarations < cell.declarations; game++) {
      await playGame(cell, game, worker);
      state.progress.games = game + 1;
    }
  } finally {
    worker?.terminate();
    Object.assign(BUDGETS.hard, original);
  }
}

function start(cell: CellPlan): void {
  if (!state.progress.done) throw new Error("a cell is already running");
  state.progress = { ...idle(), done: false };
  state.declarations = 0;
  state.workersStarted = 0;
  runCell(cell)
    .catch((error: unknown) => {
      state.progress.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
    })
    .finally(() => {
      state.progress.done = true;
    });
}

function take(): CellProgress {
  const { rows } = state.progress;
  state.progress.rows = [];
  return { ...state.progress, rows, workersStarted: state.workersStarted, visibility: document.visibilityState };
}

const device: CoachDevice = {
  info: () => ({
    hardwareConcurrency: navigator.hardwareConcurrency,
    userAgent: navigator.userAgent,
    visibility: document.visibilityState,
  }),
  start,
  take,
};
Object.defineProperty(globalThis, "__coachDevice", { value: device, configurable: true });
document.body.dataset["ready"] = "true";
