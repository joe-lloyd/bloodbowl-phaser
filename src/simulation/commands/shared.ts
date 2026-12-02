import * as fs from "node:fs";
import { type Coach } from "../coach";
import { randomCoach } from "../coaches/random";
import { heuristicCoach } from "../coaches/heuristic";
import { createPlannerCoach, plannerCoach } from "../ai/planner";
import { BUDGETS, createSearchCoach } from "../ai/search";
import { REPLY_MODEL } from "../ai/replyModelWeights";
import { parseWeights, type Weights } from "../ai/weights";
import { createJevCoach, type JevStats } from "../coaches/jev";

export type CoachName =
  | "random"
  | "heuristic"
  | "jev"
  | "planner"
  | "hard"
  | "hard-learned"
  | "legend";

export function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

export function readWeights(file: string): Weights {
  return parseWeights(JSON.parse(fs.readFileSync(file, "utf8")));
}

const SEARCH_NAMES = ["hard", "hard-learned", "legend"] as const;
type SearchName = (typeof SEARCH_NAMES)[number];

const isSearchName = (name: CoachName): name is SearchName =>
  SEARCH_NAMES.some((searchName) => searchName === name);

function searchCoachFor(name: SearchName, weightsFile?: string): Coach {
  const budget = BUDGETS[name === "legend" ? "legend" : "hard"];
  return createSearchCoach({
    budget: { samples: budget.samples, options: budget.options },
    ...(weightsFile && { weights: readWeights(weightsFile) }),
    ...(name === "hard-learned" && {
      name,
      reply: { kind: "learned", model: REPLY_MODEL },
    }),
  });
}

export function makeCoach(
  name: CoachName,
  jevStats: JevStats[],
  weightsFile?: string
): Coach {
  if (name === "random") return randomCoach;
  if (name === "heuristic") return heuristicCoach;
  if (isSearchName(name)) return searchCoachFor(name, weightsFile);
  if (name === "planner")
    return weightsFile
      ? createPlannerCoach({ weights: readWeights(weightsFile) })
      : plannerCoach;
  const apiKey = process.env["TYPESAFE_API_KEY"];
  if (!apiKey) fail("the jev coach needs TYPESAFE_API_KEY in the environment");
  const model = process.env["TYPESAFE_MODEL"];
  const coach = createJevCoach({
    apiKey,
    ...(model !== undefined && { model }),
  });
  jevStats.push(coach.stats);
  return coach;
}
