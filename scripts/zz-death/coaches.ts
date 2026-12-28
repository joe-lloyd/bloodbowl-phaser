import { STANDARD_VARIETY } from "../../src/simulation/ai/gamePlans";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { createSearchCoach } from "../../src/simulation/ai/search";
import { DEFAULT_WEIGHTS } from "../../src/simulation/ai/weights";
import type { Coach } from "../../src/simulation/coach";
import { judgeWith } from "./judge";

export interface Spec { level: "planner" | "standard" | "hard"; samples?: number; options?: number; weights?: Record<string, number>; judge?: any }
export function coachOf(spec: Spec): Coach {
  const weights: any = spec.weights ? { ...DEFAULT_WEIGHTS, ...spec.weights } : undefined;
  const w = weights ? { weights } : {};
  if (spec.level === "planner") return createPlannerCoach(w);
  if (spec.level === "standard") return createPlannerCoach({ ...w, name: "standard", variety: STANDARD_VARIETY });
  const cut = spec.judge ? { cut: judgeWith(spec.judge) } : {};
  return createSearchCoach({ name: "hard", budget: { samples: spec.samples ?? 24, options: spec.options ?? 4, cutAtHandOver: true }, ...w, ...cut } as any);
}
