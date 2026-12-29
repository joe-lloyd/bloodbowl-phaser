import { type Coach } from "../coach";
import type { GameFork } from "../../headless/HeadlessGame";
import {
  type PlayoutRound,
  type Playouts,
  type SearchBudget,
  createSearchCoach,
} from "./search";
import type { SearchReply, SearchRequest } from "./searchJobs";
import { type Weights } from "./weights";
import { plainActivation } from "./activations";

const GRACE_MS = 1500;

type SearchWorker = Pick<
  Worker,
  "postMessage" | "terminate" | "addEventListener" | "removeEventListener"
>;

interface WorkerPool {
  workers: (SearchWorker | null)[];
  create: () => SearchWorker;
  nextId: number;
  searches: WeakMap<GameFork, number>;
}

interface WorkerSearchOptions {
  budget: SearchBudget;
  weights?: Weights;
  createWorker: () => SearchWorker;
  workers?: number;
}

function workerAt(pool: WorkerPool, slot: number): SearchWorker | null {
  try {
    return (pool.workers[slot] ??= pool.create());
  } catch {
    return null;
  }
}

function ask(
  pool: WorkerPool,
  slot: number,
  request: SearchRequest
): Promise<(number | null)[]> {
  return new Promise((resolve) => {
    const none = () => request.jobs.map(() => null);
    const live = workerAt(pool, slot);
    if (!live) {
      resolve(none());
      return;
    }
    const finish = (scores: (number | null)[]) => {
      clearTimeout(timer);
      live.removeEventListener("message", onMessage);
      live.removeEventListener("error", onError);
      resolve(scores);
    };
    const onMessage = ({ data }: MessageEvent<SearchReply>) => {
      if (data.id === request.id) finish(data.scores);
    };
    const onError = () => {
      pool.workers[slot] = null;
      live.terminate();
      finish(none());
    };
    const timer = setTimeout(
      onError,
      (request.deadlineAt === undefined
        ? 5000
        : Math.max(0, request.deadlineAt - Date.now())) + GRACE_MS
    );
    live.addEventListener("message", onMessage);
    live.addEventListener("error", onError);
    try {
      live.postMessage(request);
    } catch {
      onError();
    }
  });
}

interface PlayoutSettings {
  weights: Weights | undefined;
  cutAtHandOver: boolean;
  ahead: SearchBudget["ahead"];
}

async function workerPlayouts(
  pool: WorkerPool,
  { weights, cutAtHandOver, ahead }: PlayoutSettings,
  round: PlayoutRound
): Promise<number[][]> {
  const { root, us, indices, openings, seeds, deadlineAt } = round;
  const plans = round.plans?.map((plan) => plainActivation(plan));
  const jobs = seeds
    .flatMap((seed) =>
      indices.map((index, k) => ({
        option: k,
        index,
        opening: openings?.[k],
        seed,
        ...(plans && { plan: plans[k] }),
      }))
    )
    .map((job, index) => ({ job, index }));
  const wholePlays = indices.length >= pool.workers.length;
  const slotOf = ({ job, index }: (typeof jobs)[number]) => {
    if (!wholePlays) return index % pool.workers.length;
    const byOption = job.option * seeds.length + Math.floor(index / indices.length);
    return Math.floor((byOption * pool.workers.length) / jobs.length);
  };
  const shares = pool.workers.map((_, slot) =>
    jobs.filter((job) => slotOf(job) === slot)
  );
  const scores: (number | null)[] = jobs.map(() => null);
  let search = pool.searches.get(root);
  if (search === undefined) pool.searches.set(root, (search = pool.nextId++));
  await Promise.all(
    shares.map(async (share, slot) => {
      if (share.length === 0) return;
      const got = await ask(pool, slot, {
        id: pool.nextId++,
        search,
        root,
        us,
        jobs: share.map(({ job }) => job),
        ...(deadlineAt !== undefined && { deadlineAt }),
        ...(weights && { weights }),
        ...(cutAtHandOver && { cutAtHandOver }),
        ...(ahead && { ahead }),
      });
      for (const [k, { index }] of share.entries()) {
        scores[index] = got[k] ?? null;
      }
    })
  );
  const rows: number[][] = [];
  for (const s of seeds.keys()) {
    const row = scores.slice(s * indices.length, (s + 1) * indices.length);
    if (row.every((score): score is number => score !== null)) rows.push(row);
  }
  return rows;
}

export function createWorkerSearchCoach(
  options: WorkerSearchOptions
): Coach & { close(): void } {
  const pool: WorkerPool = {
    workers: Array.from(
      { length: Math.max(1, options.workers ?? 1) },
      () => null
    ),
    create: options.createWorker,
    nextId: 1,
    searches: new WeakMap(),
  };
  const settings = {
    weights: options.weights,
    cutAtHandOver: options.budget.cutAtHandOver ?? false,
    ahead: options.budget.ahead,
  };
  const playouts: Playouts = (round) => workerPlayouts(pool, settings, round);
  return {
    ...createSearchCoach({
      budget: options.budget,
      playouts,
      getReady: () => {
        for (const slot of pool.workers.keys()) workerAt(pool, slot);
      },
      ...(options.weights && { weights: options.weights }),
    }),
    close() {
      for (const worker of pool.workers) worker?.terminate();
      pool.workers.fill(null);
    },
  };
}
