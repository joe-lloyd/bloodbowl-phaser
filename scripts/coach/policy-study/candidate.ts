import { STANDARD_VARIETY } from "../../../src/simulation/ai/gamePlans";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { BUDGETS, createSearchCoach } from "../../../src/simulation/ai/search";
import type {
  GameTypeWeights,
  RosterWeights,
  Weights,
} from "../../../src/simulation/ai/weights";
import type { Coach } from "../../../src/simulation/coach";

const KINDS = ["planner", "standard", "hard"] as const;
type CandidateKind = (typeof KINDS)[number];

interface CandidateWeights {
  weights: Weights;
  rosters: RosterWeights;
  gameTypes: GameTypeWeights;
}

export function readCandidateKind(
  name: string,
  weightsFile: string
): CandidateKind {
  const kind = KINDS.find((known) => known === name);
  if (!kind) throw new Error("Unsupported candidate");
  if (kind === "hard" && weightsFile)
    throw new Error("--candidate hard plays the default weights");
  return kind;
}

export function candidateFor(
  kind: CandidateKind,
  weights: CandidateWeights
): Coach {
  switch (kind) {
    case "hard":
      return createSearchCoach({
        name: "hard-candidate",
        budget: {
          samples: BUDGETS.hard.samples,
          options: BUDGETS.hard.options,
        },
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
