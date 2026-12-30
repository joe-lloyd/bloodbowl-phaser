import type { SimulationSeat, SimulatorOpening, simulate } from "../boundary/nativeSimulator";
import { stateChecksum } from "../headless/checksum";
import type { HeadlessGame } from "../headless/HeadlessGame";
import type { InducementInventoryEntry } from "../types/Inducements";
import type { Coach, CoachChoice } from "./coach";

interface Seat {
  settings: SimulationSeat;
  run: typeof simulate;
}

const seats = new WeakMap<Coach, Seat>();

export function withSimulator(coach: Coach, settings: SimulationSeat, run: typeof simulate): Coach {
  const seated = { ...coach };
  seats.set(seated, { settings, run });
  return seated;
}

interface Plan {
  coaches: [Coach, Coach];
  kickingTeamId?: string;
  opening?: SimulatorOpening;
}

interface Budget {
  coachSeed: number;
  maxCommands: number;
  inventory: InducementInventoryEntry[] | undefined;
}

export function nativeMatch(game: HeadlessGame, plan: Plan, budget: Budget) {
  const home = seats.get(plan.coaches[0]);
  const away = seats.get(plan.coaches[1]);
  if (!home || home.run !== away?.run) return null;
  const { choices, checksum } = home.run({
    ...(plan.opening ?? { save: game.matchSave() }),
    seed: budget.coachSeed,
    ...(budget.inventory && { inventory: budget.inventory }),
    limit: budget.maxCommands,
    coaches: [home.settings, away.settings],
    ...(plan.kickingTeamId && { kicker: plan.kickingTeamId }),
  });
  let next = 0;
  return {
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
