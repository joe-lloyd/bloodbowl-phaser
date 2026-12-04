import { getTeamById } from "../game/managers/TeamManager";
import type { Team } from "../types/Team";
import { buildCompetition, createCompetition, lockTeams, type CompetitionRules } from "./create";
import { closedBy, isClubSeason } from "./leagueSeasons";
import { seedEntrants } from "./logic";
import { saveCompetition } from "./repository";
import type { CompetitionDoc, CompetitionEntrant, LeagueDoc, OnlineSetup } from "./types";

const LEAGUE_PLAY_OFF_TEAMS = 4;

function contenders(league: LeagueDoc): CompetitionEntrant[] {
  return league.entrants.filter((entrant) => !entrant.withdrawn);
}

export function canStartPlayOffs(league: LeagueDoc): boolean {
  return (
    league.status === "complete" &&
    !league.playOffsId &&
    !league.offSeason &&
    !league.nextSeasonId &&
    contenders(league).length >= LEAGUE_PLAY_OFF_TEAMS &&
    !isClubSeason(league)
  );
}

function qualifiers(league: LeagueDoc): CompetitionEntrant[] {
  const ranked = league.standings.flatMap(
    (standing) =>
      contenders(league).find((entrant) => entrant.id === standing.entrantId) ?? []
  );
  return ranked.slice(0, LEAGUE_PLAY_OFF_TEAMS);
}

function playOffRules(league: LeagueDoc): CompetitionRules {
  return {
    type: "tournament",
    format: "single-elimination",
    playOffs: true,
    name: `${league.name} play-offs`,
    ...(league.ruleset !== undefined && { ruleset: league.ruleset }),
    ...(league.gameType !== undefined && { gameType: league.gameType }),
    ...(league.gameTypePool && { gameTypePool: league.gameTypePool }),
    ...(league.computerDifficulty !== undefined && { computerDifficulty: league.computerDifficulty }),
  };
}

function qualifierTeams(entrants: readonly CompetitionEntrant[]): Team[] {
  return entrants.map((entrant) => {
    const team = getTeamById(entrant.teamId);
    if (!team) throw new Error(`${entrant.name} is no longer in the library.`);
    return team;
  });
}

function localPlayOffs(league: LeagueDoc, entrants: readonly CompetitionEntrant[]): Promise<CompetitionDoc> {
  return createCompetition({
    ...playOffRules(league),
    organizerUid: league.organizerUid,
    entrants: qualifierTeams(entrants).map((team) => ({ team, ownerUid: league.organizerUid })),
  });
}

async function onlinePlayOffs(
  league: LeagueDoc,
  entrants: readonly CompetitionEntrant[],
  online: OnlineSetup
): Promise<CompetitionDoc> {
  const playOffs = buildCompetition({
    rules: playOffRules(league),
    organizerUid: league.organizerUid,
    entrants: seedEntrants(entrants.map((entrant) => ({ ...entrant }))),
    status: "active",
    online: { ...online, places: entrants.length, startedAt: Date.now() },
  });
  await saveCompetition(playOffs);
  const organizerTeams = entrants
    .filter((entrant) => closedBy(league, entrant))
    .flatMap((entrant) => getTeamById(entrant.teamId) ?? []);
  await lockTeams(organizerTeams, playOffs.id);
  return playOffs;
}

export async function startLeaguePlayOffs(league: LeagueDoc): Promise<{ league: LeagueDoc; playOffs: CompetitionDoc }> {
  if (!canStartPlayOffs(league)) throw new Error("This league cannot start play-offs.");
  const entrants = qualifiers(league);
  const playOffs = league.online
    ? await onlinePlayOffs(league, entrants, league.online)
    : await localPlayOffs(league, entrants);
  const updated: LeagueDoc = { ...league, playOffsId: playOffs.id, updatedAt: Date.now() };
  await saveCompetition(updated);
  return { league: updated, playOffs };
}
