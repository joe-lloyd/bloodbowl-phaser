import { getRosterByRosterName } from "../../src/data/RosterTemplates";
import {
  dehydrateTeam,
  hydrateStoredTeam,
} from "../../src/data/persistence/teamPersistence";
import { createPlayer } from "../../src/types/Player";
import { createTeam, type RosterName, type Team } from "../../src/types/Team";

export function rosterTeam(name: string, rosterName: RosterName): Team {
  const roster = getRosterByRosterName(rosterName);
  const team = createTeam(
    name,
    rosterName,
    { primary: 0, secondary: 0 },
    roster.rerollCost
  );
  team.players = roster.playerTemplates.map((template, index) =>
    createPlayer(template, team.id, index + 1)
  );
  return team;
}

export function reloadTeam(team: Team): Team {
  return hydrateStoredTeam(JSON.parse(JSON.stringify(dehydrateTeam(team)))).team;
}
