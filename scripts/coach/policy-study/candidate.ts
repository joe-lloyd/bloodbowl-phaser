import { STANDARD_VARIETY } from "../../../src/simulation/ai/gamePlans";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import {
  BUDGETS,
  createSearchCoach,
} from "../../../src/simulation/ai/search";
import {
  GAME_TYPE_WEIGHTS,
  type GameTypeWeights,
  ROSTER_WEIGHTS,
  type RosterWeights,
  type Weights,
} from "../../../src/simulation/ai/weights";
import type { Coach } from "../../../src/simulation/coach";

const KINDS = ["planner", "standard", "hard"] as const;
type CandidateKind = (typeof KINDS)[number];

interface CandidateWeights {
  weights: Weights;
  rosters: RosterWeights;
  gameTypes: GameTypeWeights;
}

export function readCandidateKind(name: string): CandidateKind {
  const kind = KINDS.find((known) => known === name);
  if (!kind) throw new Error("Unsupported candidate");
  return kind;
}

export function candidateFor(
  kind: CandidateKind,
  weights: CandidateWeights
): Coach {
  switch (kind) {
    case "hard":
      if (
        weights.rosters !== ROSTER_WEIGHTS ||
        weights.gameTypes !== GAME_TYPE_WEIGHTS
      )
        throw new Error(
          "--candidate hard takes no roster or game-type weights"
        );
      return createSearchCoach({
        name: "hard-candidate",
        budget: {
          samples: BUDGETS.hard.samples,
          options: BUDGETS.hard.options,
        },
        weights: weights.weights,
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
