import { readGameType, type GameType } from "../game/variants/gameTypes";
import { getTeamById, saveTeam } from "../game/managers/TeamManager";
import { draftRulesFor } from "../game/rules/draftRules";
import {
  applyRedraft,
  leagueRedraftBudget,
  leagueRedraftCap,
  type RedraftChoice,
} from "../game/rules/redraft";
import { RNGService } from "../services/rng/RNGService";
import { hasBlockingPendingDevelopment, type PendingRedraft, type Team } from "../types/Team";
import { createCompetition, type CompetitionRules } from "./create";
import { closeSeason, redraftComputerTeam } from "./offSeason";
import { findCompetitionById, saveCompetition } from "./repository";
import type { CompetitionEntrant, LeagueDoc, Standing } from "./types";

type Random = () => number;

export function leagueSeason(league: Pick<LeagueDoc, "season">): number {
  return league.season ?? 1;
}

function leagueDraftBudget(
  league: Pick<LeagueDoc, "redraftBase" | "rosterProfile" | "gameType">
): number {
  return (
    league.redraftBase ??
    league.rosterProfile?.draftBudget ??
    draftRulesFor(readGameType(league.gameType)).budget
  );
}

function entrantTeam(entrant: CompetitionEntrant): Team | undefined {
  return getTeamById(entrant.teamId);
}

function isClubSeason(league: LeagueDoc): boolean {
  return league.entrants.some((entrant) => entrantTeam(entrant)?.club !== undefined);
}

export function canStartOffSeason(league: LeagueDoc): boolean {
  return (
    league.status === "complete" &&
    !league.online &&
    !league.offSeason &&
    !league.nextSeasonId &&
    !isClubSeason(league)
  );
}

export function pendingRedraftBudget(team: Team, pending: PendingRedraft): number {
  return leagueRedraftBudget(pending.draftBudget, team.treasury, pending);
}

function pendingRedraftFor(league: LeagueDoc, standing: Standing | undefined): PendingRedraft {
  return {
    leagueId: league.id,
    season: leagueSeason(league),
    draftBudget: leagueDraftBudget(league),
    played: standing?.played ?? 0,
    wins: standing?.wins ?? 0,
    draws: standing?.draws ?? 0,
  };
}

async function closeEntrantSeason(
  league: LeagueDoc,
  entrant: CompetitionEntrant,
  rng: RNGService
): Promise<string | undefined> {
  const team = entrantTeam(entrant);
  if (!team) return entrant.id;
  closeSeason(team, rng, leagueSeason(league));
  const pending = pendingRedraftFor(
    league,
    league.standings.find((standing) => standing.entrantId === entrant.id)
  );
  if (team.computerCoached) {
    redraftComputerTeam(team, (settled) => pendingRedraftBudget(settled, pending), rng);
  } else {
    team.pendingRedraft = pending;
  }
  await saveTeam(team);
  return team.computerCoached ? entrant.id : undefined;
}

function busyElsewhere(league: LeagueDoc): Team[] {
  return league.entrants.flatMap((entrant) => {
    const team = entrantTeam(entrant);
    return team && (team.activeCompetitionId ?? team.pendingRedraft) ? [team] : [];
  });
}

export async function startOffSeason(
  league: LeagueDoc,
  random: Random = Math.random
): Promise<LeagueDoc> {
  if (!canStartOffSeason(league)) throw new Error("This league cannot start an off-season.");
  const busy = busyElsewhere(league);
  if (busy.length > 0)
    throw new Error(
      `${busy.map((team) => team.name).join(", ")} must finish another competition or redraft first.`
    );
  const rng = new RNGService(Math.floor(random() * 2 ** 31));
  const redrafted: string[] = [];
  for (const entrant of league.entrants) {
    const done = await closeEntrantSeason(league, entrant, rng);
    if (done) redrafted.push(done);
  }
  const updated: LeagueDoc = { ...league, offSeason: { redrafted }, updatedAt: Date.now() };
  await saveCompetition(updated);
  return updated;
}

async function storedLeague(leagueId: string): Promise<LeagueDoc> {
  const league = await findCompetitionById(leagueId);
  if (league?.type !== "league" || !league.offSeason)
    throw new Error("That league is not in its off-season.");
  return league;
}

export async function confirmLeagueRedraft(teamId: string, choice: RedraftChoice): Promise<void> {
  const team = getTeamById(teamId);
  const pending = team?.pendingRedraft;
  if (!team || !pending) throw new Error("No redraft is waiting.");
  if (hasBlockingPendingDevelopment(team))
    throw new Error(`Finish ${team.name}'s post-game steps on its team sheet first.`);
  const league = await storedLeague(pending.leagueId);
  const refusal = applyRedraft(team, choice, pendingRedraftBudget(team, pending));
  if (refusal) throw new Error(refusal);
  delete team.pendingRedraft;
  await saveTeam(team);
  const entrant = league.entrants.find((each) => each.teamId === teamId);
  if (!entrant || !league.offSeason) return;
  await saveCompetition({
    ...league,
    offSeason: { redrafted: [...new Set([...league.offSeason.redrafted, entrant.id])] },
    updatedAt: Date.now(),
  });
}

export function waitingForRedraft(league: LeagueDoc): CompetitionEntrant[] {
  const redrafted = new Set(league.offSeason?.redrafted);
  return league.entrants.filter(
    (entrant) => !redrafted.has(entrant.id) && entrantTeam(entrant) !== undefined
  );
}

function roundGameTypes(league: LeagueDoc): GameType[] | undefined {
  if (league.gameTypePool) return undefined;
  const rounds = Math.max(0, ...league.fixtures.map((fixture) => fixture.round));
  const byRound = Array.from({ length: rounds }, (_, index) =>
    league.fixtures.find((fixture) => fixture.round === index + 1)?.gameType
  );
  if (byRound.every((gameType) => gameType === undefined)) return undefined;
  return byRound.map((gameType) => gameType ?? readGameType(league.gameType));
}

function seasonName(league: LeagueDoc, season: number): string {
  const base = league.name.replace(/, season \d+$/, "");
  return `${base}, season ${String(season)}`;
}

function nextSeasonTeams(league: LeagueDoc): Team[] {
  return league.entrants.flatMap((entrant) => entrantTeam(entrant) ?? []);
}

function nextSeasonRules(league: LeagueDoc, season: number): CompetitionRules {
  const rounds = roundGameTypes(league);
  return {
    type: "league",
    name: seasonName(league, season),
    ...(league.ruleset !== undefined && { ruleset: league.ruleset }),
    ...(league.gameType !== undefined && { gameType: league.gameType }),
    ...(league.gameTypePool && { gameTypePool: league.gameTypePool }),
    ...(rounds && { roundGameTypes: rounds }),
    ...(league.computerDifficulty !== undefined && { computerDifficulty: league.computerDifficulty }),
    ...(league.rosterProfile && {
      profile: { ...league.rosterProfile, draftBudget: leagueRedraftCap(leagueDraftBudget(league)) },
    }),
  };
}

export async function startNextSeason(league: LeagueDoc): Promise<LeagueDoc> {
  if (!league.offSeason || league.nextSeasonId)
    throw new Error("This league has no off-season to finish.");
  const waiting = waitingForRedraft(league);
  if (waiting.length > 0)
    throw new Error(`Still waiting for ${waiting.map((entrant) => entrant.name).join(", ")} to redraft.`);
  const season = leagueSeason(league) + 1;
  const created = await createCompetition({
    ...nextSeasonRules(league, season),
    organizerUid: league.organizerUid,
    entrants: nextSeasonTeams(league).map((team) => ({ team, ownerUid: league.organizerUid })),
  });
  if (created.type !== "league") throw new Error("The new season is not a league.");
  const next: LeagueDoc = {
    ...created,
    season,
    previousSeasonId: league.id,
    redraftBase: leagueDraftBudget(league),
  };
  await saveCompetition(next);
  await saveCompetition({ ...league, nextSeasonId: next.id, updatedAt: Date.now() });
  return next;
}
