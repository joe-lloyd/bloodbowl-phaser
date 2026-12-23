import { type WorkerLaunch, forkWorkers } from "../catalogue-study/workers";

const HEAP_FLAG = "--max-old-space-size";
const LAB_WORKER_HEAP = `${HEAP_FLAG}=512`;

const isHeapFlag = (flag: string) =>
  flag.replaceAll("_", "-").startsWith(HEAP_FLAG);

function withLabHeap(execArgv: readonly string[]): string[] {
  if (execArgv.some((flag) => isHeapFlag(flag))) return [...execArgv];
  const chosen = process.execArgv.find((flag) => isHeapFlag(flag));
  return [...execArgv, chosen ?? LAB_WORKER_HEAP];
}

interface PoolLaunch extends WorkerLaunch {
  enough?: (done: string) => boolean;
}

export async function processPool<Job>(
  { enough, ...launch }: PoolLaunch,
  jobs: Job[],
  workers: number
): Promise<void> {
  let next = 0,
    done = 0;
  const started = Date.now();
  await forkWorkers(
    {
      ...launch,
      execArgv: withLabHeap(launch.execArgv ?? process.execArgv),
      args: [...launch.args, "--worker"],
      count: Math.min(workers, jobs.length),
    },
    (child, yes, no) => {
      let current: Job | undefined;
      child.on("message", (message: { done?: string; error?: string }) => {
        if (message.error) {
          no(new Error(message.error));
          return;
        }
        if (message.done) {
          done++;
          if (done % 40 === 0 || done === jobs.length)
            console.log(
              JSON.stringify({
                done,
                total: jobs.length,
                seconds: (Date.now() - started) / 1000,
              })
            );
        }
        if (message.done && enough?.(message.done)) next = jobs.length;
        current = jobs[next++];
        child.send(current ?? false);
      });
      child.on("exit", (code) => {
        current || code !== 0
          ? no(new Error("Worker exited during a job"))
          : yes();
      });
    }
  );
}
