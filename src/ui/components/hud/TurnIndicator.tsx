import React from "react";

import { GamePhase } from "../../../types/GameState";
import { turnProgress } from "./matchStripText";

interface TurnIndicatorProps {
  turnNumber: number | null;
  phase: GamePhase;
}

export const TurnIndicator: React.FC<TurnIndicatorProps> = ({
  turnNumber,
  phase,
}) => {
  if (!turnNumber && phase !== GamePhase.HALFTIME) {
    return null;
  }

  return (
    <div className="flex flex-col items-center pointer-events-none select-none">
      <div className="match-turn -skew-x-12">
        <div className="skew-x-12 whitespace-nowrap font-hud-display uppercase">
          <TurnLabel phase={phase} turnNumber={turnNumber} />
        </div>
      </div>
    </div>
  );
};

function TurnLabel({ phase, turnNumber }: TurnIndicatorProps) {
  if (phase === GamePhase.HALFTIME) return "HALF TIME";
  if (phase === GamePhase.KICKOFF) return "KICKOFF";
  if (phase === GamePhase.SETUP) return "SETUP";
  return <span data-testid="turns-left">{turnProgress(turnNumber ?? 0)}</span>;
}
