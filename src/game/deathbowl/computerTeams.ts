import type { RosterName, Team } from "../../types/Team";
import { getRosterByRosterName } from "../../data/RosterTemplates";
import type { ComputerTeamTemplate } from "../../data/computerTeamCatalogue";
import {
  createComputerTeamFromTemplate,
  getComputerTeamTemplates,
} from "../../competition/computerTeamTemplates";
import { entryProblems } from "./entry";

function deathbowlTeam(template: ComputerTeamTemplate): Team | null {
  const team = createComputerTeamFromTemplate(template.id);
  const legal = entryProblems(team, getRosterByRosterName(team.rosterName)).length === 0;
  return legal ? team : null;
}

export function deathbowlComputerTeams(
  count: number,
  taken: readonly RosterName[],
  random: () => number
): Team[] {
  const pool = getComputerTeamTemplates().filter(
    ({ rosterName }) => !taken.includes(rosterName)
  );
  const teams: Team[] = [];
  while (teams.length < count && pool.length > 0) {
    const [template] = pool.splice(Math.floor(random() * pool.length), 1);
    const team = template ? deathbowlTeam(template) : null;
    if (team && teams.every(({ rosterName }) => rosterName !== team.rosterName))
      teams.push(team);
  }
  return teams;
}
