import { z } from "zod";
import { STANDARD_VARIETY } from "../../../src/simulation/ai/gamePlans";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import {
  BUDGETS,
  type SearchBudget,
  createSearchCoach,
  withoutDeadline,
} from "../../../src/simulation/ai/search";
import type {
  GameTypeWeights,
  RosterWeights,
  Weights,
} from "../../../src/simulation/ai/weights";
import type { Coach } from "../../../src/simulation/coach";

const KINDS = ["planner", "standard", "hard"] as const;
type CandidateKind = (typeof KINDS)[number];

export interface CandidateWeights {
  weights: Weights;
  rosters: RosterWeights;
  gameTypes: GameTypeWeights;
}

export function readCandidateKind(name: string): CandidateKind {
  const kind = KINDS.find((known) => known === name);
  if (!kind) throw new Error("Unsupported candidate");
  return kind;
}

export function readHardSamples(
  text: string,
  sides: { candidate: CandidateKind; opponent: string }
): number | null {
  if (!text) return null;
  const samples = Number(text);
  if (!Number.isSafeInteger(samples) || samples < 1)
    throw new Error("--hard-samples must be a whole number above zero");
  if (sides.candidate !== "hard" && sides.opponent !== "hard")
    throw new Error("--hard-samples needs a Hard candidate or opponent");
  return samples;
}

export interface HardShape {
  samples: number;
  options?: number;
}

export function readHardShape(text: string): HardShape {
  const [samples, options] = (/^(\d+)x(\d+)$/.exec(text) ?? [])
    .slice(1)
    .map(Number);
  if (!samples || !options || options < 2)
    throw new Error(
      "a Hard shape is SAMPLESxPLAYS with at least 1 sample and 2 plays, such as 8x10"
    );
  return { samples, options };
}

interface HardBudget {
  options: number;
  cutAtHandOver?: boolean | undefined;
}

const cutOf = (budget: HardBudget) => budget.cutAtHandOver ?? false;

const atSamples = (budget: HardBudget, samples: number): SearchBudget => ({
  samples,
  options: budget.options,
  ...(cutOf(budget) && { cutAtHandOver: true }),
});

export function candidateFor(
  kind: CandidateKind,
  weights: CandidateWeights,
  shape: HardShape | null
): Coach {
  switch (kind) {
    case "hard":
      return createSearchCoach({
        name: "hard-candidate",
        budget:
          shape === null
            ? withoutDeadline(BUDGETS.hard)
            : atSamples({ ...BUDGETS.hard, ...shape }, shape.samples),
        ...weights,
      });
    case "standard":
      return createPlannerCoach({
        name: "standard",
        variety: STANDARD_VARIETY,
        ...weights,
      });
    case "planner":
      return createPlannerCoach({ name: "planner-skill-plans", ...weights });
  }
}

const isFunction = (value: unknown) => typeof value === "function";

const hardBudget = z.object({
  options: z.number(),
  cutAtHandOver: z.boolean().optional(),
});
const frozenTree = z.object({
  makeCoach: z.custom<(name: string, jevStats: []) => Coach>(isFunction),
  createSearchCoach: z
    .custom<(options: { budget: SearchBudget }) => Coach>(isFunction)
    .optional(),
  BUDGETS: z.object({ hard: hardBudget }).optional(),
  createPlannerCoach: z
    .custom<(options: CandidateWeights) => Coach>(isFunction)
    .optional(),
});

interface FrozenPolicy {
  opponent: string;
  hardSamples: number | null;
  weights: CandidateWeights | null;
}

export function frozenOpponent(
  tree: unknown,
  { opponent, hardSamples, weights }: FrozenPolicy
): Coach {
  const frozen = frozenTree.parse(tree);
  if (weights) {
    if (!frozen.createPlannerCoach)
      throw new Error("The frozen tree cannot build a planner at other weights");
    return frozen.createPlannerCoach(weights);
  }
  if (opponent !== "hard" || hardSamples === null)
    return frozen.makeCoach(opponent, []);
  if (!frozen.createSearchCoach || !frozen.BUDGETS)
    throw new Error("The frozen tree cannot build Hard at a sample count");
  return frozen.createSearchCoach({
    budget: atSamples(frozen.BUDGETS.hard, hardSamples),
  });
}

interface SideCuts {
  candidate: boolean | null;
  frozen: boolean | null;
}

export function cutsBySide(
  tree: unknown,
  sides: { candidate: CandidateKind; opponent: string }
): SideCuts {
  const frozen = frozenTree.parse(tree).BUDGETS;
  return {
    candidate: sides.candidate === "hard" ? cutOf(BUDGETS.hard) : null,
    frozen: sides.opponent === "hard" && frozen ? cutOf(frozen.hard) : null,
  };
}
