import { Worker } from "node:worker_threads";
import { type Coach } from "../coach";
import { BUDGETS } from "./search";
import type { SearchReply, SearchRequest } from "./searchJobs";
import { createWorkerSearchCoach } from "./workerSearchCoach";

class SearchThread extends EventTarget {
  private readonly thread = new Worker(new URL("searchThread.ts", import.meta.url));

  constructor() {
    super();
    this.thread.on("message", (data: SearchReply) => {
      this.dispatchEvent(new MessageEvent("message", { data }));
    });
    this.thread.on("error", () => {
      this.dispatchEvent(new Event("error"));
    });
  }

  postMessage(request: SearchRequest): void {
    this.thread.postMessage(request);
  }

  terminate(): void {
    void this.thread.terminate();
  }
}

export function createThreadSearchCoach(threads: number): Coach & { close(): void } {
  return createWorkerSearchCoach({
    budget: BUDGETS.hard,
    workers: threads,
    createWorker: () => new SearchThread(),
  });
}
