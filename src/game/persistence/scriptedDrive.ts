import type { GameState } from "../../types/GameState";
import type { TurnManagerState } from "../managers/TurnManager";

export interface ScriptedDrive {
  state: GameState;
  kicking: string;
}

export function turnsAtKickoff({ state, kicking }: ScriptedDrive): TurnManagerState {
  return {
    turnCounts: {
      [state.turn.teamId]: state.turn.turnNumber,
      [kicking]: state.turn.turnNumber - 1,
    },
    driveKickingTeamId: kicking,
    firstHalfKickingTeamId: kicking,
    turnoverInProgress: false,
  };
}
