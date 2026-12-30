import type { SimulationReport, SimulationSeat, SimulatorOpening, simulate } from "../boundary/nativeSimulator";
import { stateChecksum } from "../headless/checksum";
import type { HeadlessGame } from "../headless/HeadlessGame";
import type { InducementInventoryEntry } from "../types/Inducements";
import type { Coach, CoachChoice } from "./coach";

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
  opening?: SimulatorOpening;
  game?: HeadlessGame;
  onNativeStudy?: (report: SimulationReport) => void;
  onNativeRolls?: (report: SimulationReport) => void;
}

interface Budget {
  coachSeed: number;
  maxCommands: number;
  inventory: InducementInventoryEntry[] | undefined;
}

function includeReport(plan: Plan): { report?: "match" | "training" | "study" } {
  if (plan.onNativeStudy) return { report: "study" };
  if (plan.onNativeRolls) return { report: "training" };
  return plan.game ? {} : { report: "match" };
}

export function nativeMatch(game: HeadlessGame, plan: Plan, budget: Budget) {
  const home = seats.get(plan.coaches[0]);
  const away = seats.get(plan.coaches[1]);
  if (!home || home.run !== away?.run) return null;
  const { choices, checksum, report } = home.run({
    ...includeReport(plan),
    ...(plan.opening ?? { save: game.matchSave() }),
    seed: budget.coachSeed,
    ...(budget.inventory && { inventory: budget.inventory }),
    limit: budget.maxCommands,
    coaches: [home.settings, away.settings],
    ...(plan.kickingTeamId && { kicker: plan.kickingTeamId }),
  });
  if (report) {
    home.onThinking?.(report.thinkingMs[0]);
    away.onThinking?.(report.thinkingMs[1]);
  }
  let next = 0;
  return {
    report,
    choices,
    choose(count: number): CoachChoice {
      const row = choices[next++];
      if (!row || row[0] >= count)
        throw new Error(`Rust and the recorder disagree at decision ${String(next)}`);
      const [index, note] = row;
      return { index, ...(note !== undefined && { note }) };
    },
    verify() {
      if (next !== choices.length || checksum !== stateChecksum(game))
        throw new Error(`Rust and the recorder ended in different positions after ${String(next)} decisions`);
    },
  };
}
