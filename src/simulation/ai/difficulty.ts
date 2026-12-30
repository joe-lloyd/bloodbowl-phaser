import { type Coach } from "../coach";
import { createPlannerCoach } from "./planner";
import { STANDARD_VARIETY } from "./gamePlans";
import { BUDGETS } from "./search";
import { createWorkerSearchCoach } from "./workerSearchCoach";

import type { Difficulty } from "../../game/difficulty";

const MAX_WORKERS = 8;

export function coachFor(difficulty: Difficulty): Coach & { close?(): void } {
  if (difficulty === "standard")
    return createPlannerCoach({
      name: "standard",
      variety: STANDARD_VARIETY,
    });
  const cores = navigator.hardwareConcurrency;
  return createWorkerSearchCoach({
    budget: BUDGETS[difficulty],
    workers: Math.max(1, Math.min(MAX_WORKERS, cores - 1)),
    createWorker: () =>
      new Worker(new URL("searchWorker.ts", import.meta.url), {
        type: "module",
      }),
  });
}
