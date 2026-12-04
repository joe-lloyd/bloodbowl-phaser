import { z } from "zod";
import { STANDARD_VARIETY } from "../../../src/simulation/ai/gamePlans";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import {
  BUDGETS,
  type SearchBudget,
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

export function readCandidateShape(
  text: string,
  candidate: CandidateKind
): SearchBudget | null {
  if (!text) return null;
  const [samples, options] = (/^(\d+)x(\d+)$/.exec(text) ?? [])
    .slice(1)
    .map(Number);
  if (!samples || !options || options < 2)
    throw new Error(
      "--candidate-shape must be SAMPLESxPLANS with at least 1 sample and 2 plans, such as 6x6"
    );
  if (candidate !== "hard")
    throw new Error("--candidate-shape needs --candidate hard");
  return { samples, options };
}

export const candidateBudget = (
  shape: SearchBudget | null,
  hardSamples: number | null
): SearchBudget =>
  shape ?? {
    samples: hardSamples ?? BUDGETS.hard.samples,
    options: BUDGETS.hard.options,
  };

export function candidateFor(
  kind: CandidateKind,
  weights: CandidateWeights,
  hard: SearchBudget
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
        budget: hard,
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

const isFunction = (value: unknown) => typeof value === "function";

const hardBudget = z.object({ options: z.number() });
const frozenTree = z.object({
  makeCoach: z.custom<(name: string, jevStats: []) => Coach>(isFunction),
  createSearchCoach: z
    .custom<(options: { budget: SearchBudget }) => Coach>(isFunction)
    .optional(),
  BUDGETS: z.object({ hard: hardBudget }).optional(),
});

export function frozenOpponent(
  tree: unknown,
  opponent: string,
  hardSamples: number | null
): Coach {
  const frozen = frozenTree.parse(tree);
  if (opponent !== "hard" || hardSamples === null)
    return frozen.makeCoach(opponent, []);
  if (!frozen.createSearchCoach || !frozen.BUDGETS)
    throw new Error("The frozen tree cannot build Hard at a sample count");
  return frozen.createSearchCoach({
    budget: { samples: hardSamples, options: frozen.BUDGETS.hard.options },
  });
}
