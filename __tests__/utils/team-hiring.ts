import type { getRosterByRosterName } from "../../src/data/RosterTemplates";
import { hirePlayer } from "../../src/game/rules/teamPricing";
import type { Team } from "../../src/types/Team";

type Roster = ReturnType<typeof getRosterByRosterName>;

export function hire(
  team: Team,
  roster: Roster,
  positions: Record<string, number>
): void {
  for (const [positionName, count] of Object.entries(positions)) {
    for (let i = 0; i < count; i++) {
      const found = roster.playerTemplates.find(
        (candidate) => candidate.positionName === positionName
      );
      if (!found) throw new Error(`${positionName} is not on this roster.`);
      const hired = hirePlayer(team, found);
      if (hired.amount == null) throw new Error(hired.reason);
    }
  }
}
