import { getTeamById, loadTeams, saveTeam } from "../game/managers/TeamManager";
import type { Team } from "../types/Team";
import { lockTeams } from "./create";
import { findCompetitionById } from "./repository";
import { clearActiveCompetition, releaseFinishedEntrant } from "./resultRecording";
import type { CompetitionDoc } from "./types";

function heldForNextSeason(team: Pick<Team, "id">, competition: CompetitionDoc): boolean {
  if (competition.type !== "league" || !competition.offSeason || competition.nextSeasonId) return false;
  const dropped = new Set(competition.offSeason.dropped);
  return competition.entrants.some(
    (entrant) => entrant.teamId === team.id && !dropped.has(entrant.id)
  );
}

export function lockIsStale(
  team: Pick<Team, "id">,
  competition: CompetitionDoc | null
): boolean {
  if (!competition) return false;
  if (heldForNextSeason(team, competition)) return false;
  if (competition.status === "complete") return true;
  return competition.entrants.every(
    (entrant) => !(entrant.teamId === team.id && !entrant.withdrawn)
  );
}

async function seasonCarriedInto(
  team: Pick<Team, "id">,
  competition: CompetitionDoc
): Promise<string | undefined> {
  if (competition.type !== "league" || !competition.nextSeasonId) return undefined;
  const next = await findCompetitionById(competition.nextSeasonId);
  const entered = next?.entrants.some((entrant) => entrant.teamId === team.id && !entrant.withdrawn);
  return next?.status === "active" && entered ? next.id : undefined;
}

export async function releaseFinishedEntries(): Promise<void> {
  const locked = loadTeams().filter(
    (team) => team.activeCompetitionId && !team.computerCoached
  );
  for (const team of locked) {
    const competitionId = team.activeCompetitionId;
    if (!competitionId) continue;
    const competition = await findCompetitionById(competitionId);
    if (competition && heldForNextSeason(team, competition)) continue;
    const nextSeason = competition && (await seasonCarriedInto(team, competition));
    if (nextSeason) {
      await lockTeams([team], nextSeason);
      continue;
    }
    if (competition?.status === "complete")
      await releaseFinishedEntrant(team.id, competition);
    else if (lockIsStale(team, competition))
      await clearActiveCompetition(team.id, competitionId);
  }
  await releaseStaleRedrafts();
}

export async function releaseStaleRedrafts(): Promise<void> {
  for (const team of loadTeams()) {
    const pending = team.pendingRedraft;
    if (!pending) continue;
    const league = await findCompetitionById(pending.leagueId);
    if (league && heldForNextSeason(team, league)) continue;
    delete team.pendingRedraft;
    await saveTeam(team);
  }
}

export async function claimOwnEntries(
  competition: CompetitionDoc,
  uid: string | undefined
): Promise<void> {
  if (!uid || competition.status !== "active") return;
  const unlocked = competition.entrants.flatMap((entrant) => {
    if (entrant.ownerUid !== uid || entrant.withdrawn) return [];
    const team = getTeamById(entrant.teamId);
    if (!team || team.computerCoached) return [];
    const held = team.activeCompetitionId;
    const previous = competition.type === "league" ? competition.previousSeasonId : undefined;
    return held === undefined || held === previous ? [team] : [];
  });
  await lockTeams(unlocked, competition.id);
}
