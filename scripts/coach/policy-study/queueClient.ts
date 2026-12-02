import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  claimPair,
  registerHost,
  storeFile,
} from "../../../src/boundary/labQueue";
import type { JobSource } from "./pool";
import type { PolicyJob } from "./schedule";

interface QueueWork {
  queue: string;
  host: string;
  out: string;
  manifest: object;
  jobs: PolicyJob[];
}

export async function queueSource(
  work: QueueWork
): Promise<JobSource<PolicyJob>> {
  const { queue, host, out } = work;
  const pending: PolicyJob[] = [];
  const local = (folder: string, file: string) => path.join(out, folder, file);
  const upload = async (id: string) => {
    const url = `${queue}/${encodeURIComponent(host)}`;
    const trace = local("traces", id + ".json.gz");
    if (existsSync(trace))
      await storeFile(`${url}/traces/${id}.json.gz`, readFileSync(trace));
    await storeFile(
      `${url}/games/${id}.json`,
      readFileSync(local("games", id + ".json"))
    );
  };
  const take = async (owed: (job: PolicyJob) => boolean) => {
    for (const job of work.jobs) {
      if (!owed(job)) continue;
      if (existsSync(local("games", job.id + ".json"))) await upload(job.id);
      else pending.push(job);
    }
  };
  const owed = new Set(
    await registerHost(queue, { host, manifest: { ...work.manifest, host } })
  );
  await take((job) => owed.has(job.id));
  const next = async (): Promise<PolicyJob | undefined> => {
    while (pending.length === 0) {
      const pair = await claimPair(queue, host);
      if (pair === null) return undefined;
      await take((job) => job.pair === pair);
    }
    return pending.shift();
  };
  let turn: Promise<unknown> = Promise.resolve();
  return {
    next: () => {
      const job = turn.then(next);
      turn = job.catch(() => undefined);
      return job;
    },
    finished: upload,
  };
}
