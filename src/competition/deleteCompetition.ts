import {
  assertTeamLibraryLoaded,
  loadTeams,
  saveTeams,
} from "../game/managers/TeamManager";
import type { Team } from "../types/Team";
import { deleteCompetitionDoc } from "./repository";
import type { CompetitionDoc } from "./types";

function isHomeLeague(competition: CompetitionDoc, teams: readonly Team[]): boolean {
  return teams.some(
    ({ club }) =>
      club?.league?.leagueId === competition.id ||
      club?.league?.playOffsId === competition.id
  );
}

function hasOtherCoach(competition: CompetitionDoc, uid: string | null): boolean {
  const owners = competition.entrants.map((entrant) => entrant.ownerUid);
  return [...competition.participantUids, ...owners].some(
    (owner) => owner !== null && owner !== uid
  );
}

export function canDeleteCompetition(
  competition: CompetitionDoc,
  uid: string | null,
  teams: readonly Team[]
): boolean {
  const organizer =
    competition.organizerUid === null || competition.organizerUid === uid;
  return (
    organizer &&
    !hasOtherCoach(competition, uid) &&
    !isHomeLeague(competition, teams)
  );
}

function released(team: Team): Team {
  const { activeCompetitionId: _released, ...free } = team;
  return free;
}

export async function deleteCompetition(competition: CompetitionDoc): Promise<void> {
  assertTeamLibraryLoaded();
  await deleteCompetitionDoc(competition);
  const entered = (team: Team) => team.activeCompetitionId === competition.id;
  const kept = loadTeams()
    .filter((team) => !(team.computerCoached && entered(team)))
    .map((team) => (entered(team) ? released(team) : team));
  await saveTeams(kept);
}
