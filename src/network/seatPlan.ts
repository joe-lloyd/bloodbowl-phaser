import type { ComputerMatchSave } from "../headless/serialization";
import type { SeatedTeams } from "../game/seating";

export const seatPlanOf = (
  teams: SeatedTeams,
  humanTeamId: string,
  difficulty: string
): ComputerMatchSave => {
  if (teams.length === 4) return { humanTeamId, difficulty };
  const computer = teams.find(({ id }) => id !== humanTeamId) ?? teams[1];
  return { computerTeamId: computer.id, difficulty };
};
