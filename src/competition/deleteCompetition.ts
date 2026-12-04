import {
  assertTeamLibraryLoaded,
  loadTeams,
  saveTeams,
} from "../game/managers/TeamManager";
import type { Team } from "../types/Team";
import { deleteCompetitionDoc, getCompetition } from "./repository";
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

function clubSquads(teams: readonly Team[]): Set<string> {
  return new Set(
    teams.flatMap(({ club }) => [
      ...(club?.league?.rivalIds ?? []),
      ...(club?.league?.benchIds ?? []),
    ])
  );
}

function computerCopies(competition: CompetitionDoc, teams: readonly Team[]): Set<string> {
  if (competition.type === "tournament" && competition.playOffs) return new Set();
  const entered = new Set(
    competition.entrants
      .filter((entrant) => entrant.computerCoached)
      .map((entrant) => entrant.teamId)
  );
  const squads = clubSquads(teams);
  const copies = teams.filter(
    (team) =>
      team.computerCoached &&
      !squads.has(team.id) &&
      (team.activeCompetitionId === competition.id ||
        (team.activeCompetitionId === undefined && entered.has(team.id)))
  );
  return new Set(copies.map((team) => team.id));
}

async function assertStillDeletable(competition: CompetitionDoc, uid: string | null): Promise<void> {
  const latest = await getCompetition(competition.type, competition.id);
  if (latest && !canDeleteCompetition(latest, uid, loadTeams())) {
    throw new Error(`Another coach has joined ${competition.name}, so it can no longer be deleted.`);
  }
}

export async function deleteCompetition(
  competition: CompetitionDoc,
  uid: string | null
): Promise<void> {
  assertTeamLibraryLoaded();
  await assertStillDeletable(competition, uid);
  await deleteCompetitionDoc(competition);
  const copies = computerCopies(competition, loadTeams());
  await saveTeams(
    loadTeams().map((team) =>
      team.activeCompetitionId === competition.id ? released(team) : team
    )
  );
  await saveTeams(loadTeams().filter((team) => !copies.has(team.id)));
}
