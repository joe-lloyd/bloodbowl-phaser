import type { SimulationReport, SimulationSeat, SimulatorOpening, SimulatorStart, simulate } from "../boundary/nativeSimulator";
import type { InducementInventoryEntry } from "../types/Inducements";
import type { Coach } from "./coach";

export interface CoachSettings extends SimulationSeat {
  onThinking?: (ms: number) => void;
}

interface Seat {
  settings: SimulationSeat;
  onThinking: CoachSettings["onThinking"];
  run: typeof simulate;
}

const seats = new WeakMap<Coach, Seat>();

export function withSimulator(coach: Coach, { onThinking, ...settings }: CoachSettings, run: typeof simulate): Coach {
  const seated = { ...coach };
  seats.set(seated, { settings, run, onThinking });
  return seated;
}

interface Plan {
  coaches: [Coach, Coach];
  kickingTeamId?: string;
  onNativeStudy?: (report: SimulationReport) => void;
  onNativeRolls?: (report: SimulationReport) => void;
}

interface Budget {
  coachSeed: number;
  maxCommands: number;
  inventory: InducementInventoryEntry[] | undefined;
}

function reportMode(plan: Plan) {
  if (plan.onNativeStudy) return "study";
  if (plan.onNativeRolls) return "training";
  return "match";
}

export function nativeMatch(plan: Plan) {
  const home = seats.get(plan.coaches[0]);
  const away = seats.get(plan.coaches[1]);
  if (!home || home.run !== away?.run) return null;
  return async (opening: SimulatorOpening | SimulatorStart, budget: Budget) => {
    const { choices, report } = await home.run({
      report: reportMode(plan),
      ...opening,
      seed: budget.coachSeed,
      ...(budget.inventory && { inventory: budget.inventory }),
      limit: budget.maxCommands,
      coaches: [home.settings, away.settings],
      ...(plan.kickingTeamId && { kicker: plan.kickingTeamId }),
    });
    if (!report) throw new Error("Missing match report from the Rust simulator");
    home.onThinking?.(report.thinkingMs[0]);
    away.onThinking?.(report.thinkingMs[1]);
    plan.onNativeStudy?.(report);
    plan.onNativeRolls?.(report);
    return { report, choices };
  };
}
