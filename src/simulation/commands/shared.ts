import { type SimulationSeat, simulate, simulatorEnvironment, weightSource } from "../../boundary/nativeSimulator";
import { withSimulator } from "../nativeMatch";
import { type Coach } from "../coach";
import { randomCoach } from "../coaches/random";
import { heuristicCoach } from "../coaches/heuristic";
import { createPlannerCoach, plannerCoach } from "../ai/planner";
import { BUDGETS, createSearchCoach, withoutDeadline } from "../ai/search";
import { parseWeights, type Weights } from "../ai/weights";
import { createJevCoach, type JevStats } from "../coaches/jev";

export type CoachName =
  | "random"
  | "heuristic"
  | "jev"
  | "planner"
  | "hard"
  | "legend";

export function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

export function readWeights(file: string): Weights {
  return parseWeights(weightSource(file));
}

export function simulationCoach(coach: Coach, settings: SimulationSeat): Coach {
  return simulatorEnvironment().BB_SIM_ENGINE === "typescript" ? coach : withSimulator(coach, settings, simulate);
}

export function makeCoach(
  name: CoachName,
  jevStats: JevStats[],
  weightsFile?: string
): Coach {
  if (name === "random") return simulationCoach(randomCoach, { level: name });
  if (name === "heuristic") return simulationCoach(heuristicCoach, { level: name });
  if (name !== "jev") {
    const tuning = weightsFile ? { weights: readWeights(weightsFile) } : {};
    if (name === "planner") {
      const planner = weightsFile ? createPlannerCoach(tuning) : plannerCoach;
      return simulationCoach(planner, { level: name, ...tuning });
    }
    const coach = createSearchCoach({ budget: withoutDeadline(BUDGETS[name]), ...tuning });
    return simulationCoach(coach, { level: name, ...tuning });
  }
  const apiKey = simulatorEnvironment().TYPESAFE_API_KEY;
  if (!apiKey) fail("the jev coach needs TYPESAFE_API_KEY in the environment");
  const model = simulatorEnvironment().TYPESAFE_MODEL;
  const coach = createJevCoach({
    apiKey,
    ...(model !== undefined && { model }),
  });
  jevStats.push(coach.stats);
  return coach;
}
