import { forkWorkers } from "../catalogue-study/workers";

interface PoolSpawn {
  entry: string;
  args: string[];
  workers: number;
}

export interface JobSource<Job> {
  next: () => Promise<Job | undefined>;
  finished: (id: string) => Promise<void>;
}

interface WorkerMessage {
  done?: string;
  error?: string;
}

export async function pullPool<Job>(
  spawn: PoolSpawn,
  source: JobSource<Job>
): Promise<void> {
  let done = 0;
  const started = Date.now();
  const uploads: Promise<void>[] = [];
  await forkWorkers(
    {
      entry: spawn.entry,
      args: [...spawn.args, "--worker"],
      count: spawn.workers,
    },
    (child, yes, no) => {
      let busy = false;
      const feed = async () => {
        const job = await source.next();
        busy = job !== undefined;
        child.send(job ?? false);
      };
      child.on("message", (message: WorkerMessage) => {
        if (message.error) {
          no(new Error(message.error));
          return;
        }
        if (message.done) {
          done++;
          if (done % 40 === 0)
            console.log(
              JSON.stringify({ done, seconds: (Date.now() - started) / 1000 })
            );
          const upload = source.finished(message.done);
          upload.catch(no);
          uploads.push(upload);
        }
        feed().catch(no);
      });
      child.on("exit", (code) => {
        if (busy || code !== 0) no(new Error("Worker exited during a job"));
        else yes();
      });
    }
  );
  await Promise.all(uploads);
}

export async function processPool<Job>(
  entry: string,
  args: string[],
  jobs: Job[],
  workers: number
): Promise<void> {
  let next = 0;
  await pullPool(
    { entry, args, workers: Math.min(workers, jobs.length) },
    {
      next: () => Promise.resolve(jobs[next++]),
      finished: () => Promise.resolve(),
    }
  );
}
