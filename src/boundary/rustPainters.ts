import { type LookJob, lookReplySchema, type PaintedLook } from "./rustPainterJobs";

const MOST_WORKERS = 3;
const MOST_MEMORY = 64 * 1024 * 1024;

interface Waiting {
  readonly job: LookJob;
  readonly resolve: (painted: PaintedLook) => void;
  readonly reject: (error: Error) => void;
}

const pool: { idle: Worker[]; started: number; queue: Waiting[] } = { idle: [], started: 0, queue: [] };

function workerLimit(): number {
  return Math.min(MOST_WORKERS, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
}

function freeWorker(): Worker | undefined {
  const idle = pool.idle.pop();
  if (idle || pool.started >= workerLimit()) return idle;
  pool.started += 1;
  return new Worker(new URL("rustPainterWorker.ts", import.meta.url), { type: "module" });
}

function retire(worker: Worker): void {
  worker.terminate();
  pool.started -= 1;
}

function give(worker: Worker, { job, resolve, reject }: Waiting): void {
  const listening = new AbortController();
  const { signal } = listening;
  worker.addEventListener("message", ({ data }: MessageEvent) => {
    listening.abort();
    const { painted, error, memory } = lookReplySchema.parse(data);
    if (memory > MOST_MEMORY || pool.queue.length === 0) retire(worker);
    else pool.idle.push(worker);
    if (painted) resolve(painted);
    else reject(new Error(error ?? "The player art could not be painted"));
    runNext();
  }, { signal });
  worker.addEventListener("error", (event) => {
    listening.abort();
    retire(worker);
    reject(new Error(event.message));
    runNext();
  }, { signal });
  worker.postMessage(job);
}

function runNext(): void {
  while (pool.queue.length > 0) {
    const worker = freeWorker();
    if (!worker) return;
    const next = pool.queue.shift();
    if (next) give(worker, next);
  }
}

export function paintInRust(look: string, files: string[], extras: string[]): Promise<PaintedLook> {
  return new Promise((resolve, reject) => {
    pool.queue.push({ job: { look, files, extras }, resolve, reject });
    runNext();
  });
}

export function stopPainting(): void {
  for (const { reject } of pool.queue.splice(0)) reject(new Error("The match ended before its art was painted"));
}
