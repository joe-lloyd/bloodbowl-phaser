import { z } from "zod";
import { paintMatchLook } from "./matchPainter";
import { type PaintJob, type PaintReply, paintReplySchema } from "./matchPainterJobs";

const MOST_WORKERS = 3;

const replySchema = z.object({ painted: paintReplySchema.optional(), error: z.string().optional() });

interface Waiting {
  readonly job: PaintJob;
  readonly signal: AbortSignal;
  resolve(painted: PaintReply): void;
  reject(error: Error): void;
}

const pool: { idle: Worker[]; started: number; queue: Waiting[] } = { idle: [], started: 0, queue: [] };

function workerLimit(): number {
  return Math.min(MOST_WORKERS, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
}

function freeWorker(): Worker | undefined {
  const idle = pool.idle.pop();
  if (idle || pool.started >= workerLimit()) return idle;
  pool.started += 1;
  return new Worker(new URL("matchPainterWorker.ts", import.meta.url), { type: "module" });
}

function give(worker: Worker, waiting: Waiting): void {
  const listening = new AbortController();
  const { signal } = listening;
  worker.addEventListener("message", ({ data }: MessageEvent) => {
    listening.abort();
    pool.idle.push(worker);
    const { painted, error } = replySchema.parse(data);
    if (painted) waiting.resolve(painted);
    else waiting.reject(new Error(error ?? "The player art could not be painted"));
    runNext();
  }, { signal });
  worker.addEventListener("error", (event) => {
    listening.abort();
    worker.terminate();
    pool.started -= 1;
    waiting.reject(new Error(event.message));
    runNext();
  }, { signal });
  worker.postMessage(waiting.job);
}

function runNext(): void {
  const left = pool.queue.filter(({ signal }) => signal.aborted);
  pool.queue = pool.queue.filter(({ signal }) => !signal.aborted);
  for (const waiting of left) waiting.reject(new Error("The match ended before its art was painted"));
  while (pool.queue.length > 0) {
    const worker = freeWorker();
    if (!worker) return;
    const next = pool.queue.shift();
    if (next) give(worker, next);
  }
}

export function paintInWorker(job: PaintJob, signal: AbortSignal): Promise<PaintReply> {
  if (typeof Worker === "undefined") return paintMatchLook(job);
  return new Promise((resolve, reject) => {
    pool.queue.push({ job, signal, resolve, reject });
    runNext();
  });
}
