import { addPlayerToTeam, calculateTeamValue, type RosterName, type Team, type TeamRoster } from "../../types/Team";
import { createPlayer, PositionKeyWord } from "../../types/Player";
import { getRosterByRosterName } from "../../data/RosterTemplates";
import type { ComputerTeamTemplate } from "../../data/computerTeamCatalogue";
import {
  createComputerTeamFromTemplate,
  getComputerTeamTemplates,
} from "../../competition/computerTeamTemplates";
import { matchTypeRules } from "../variants/gameTypeRules";
import { entryProblems } from "./entry";

const DEATHBOWL = matchTypeRules("deathbowl");

function cheapestLineman(roster: TeamRoster) {
  const linemen = roster.playerTemplates.filter(({ keywords }) =>
    keywords.includes(PositionKeyWord.LINEMAN)
  );
  const lowest = Math.min(...linemen.map(({ cost }) => cost));
  return linemen.find(({ cost }) => cost === lowest);
}

function fillTheArm(team: Team): Team {
  const lineman = cheapestLineman(getRosterByRosterName(team.rosterName));
  team.treasury = DEATHBOWL.draft.budget - calculateTeamValue(team);
  while (lineman && team.players.length < DEATHBOWL.setup.maxOnPitch) {
    const player = createPlayer(structuredClone(lineman), team.id, team.players.length + 1);
    if (!addPlayerToTeam(team, player)) break;
  }
  team.teamValue = calculateTeamValue(team);
  return team;
}

function deathbowlTeam(template: ComputerTeamTemplate): Team | null {
  const team = fillTheArm(createComputerTeamFromTemplate(template.id));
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
