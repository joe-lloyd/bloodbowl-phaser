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
import { hasBlockingPendingDevelopment, type PendingRedraft, type PlayOffFinish, type Team } from "../types/Team";
import { buildCompetition, createCompetition, lockTeams, type CompetitionRules } from "./create";
import { seedEntrants } from "./logic";
import { closeSeason, redraftComputerTeam } from "./offSeason";
import { findCompetitionById, getCompetition, saveCompetition, updateCompetition } from "./repository";
import { PLAY_OFF_PRIZES, playOffPlaces } from "./seasonEnd";
import { clearActiveCompetition } from "./resultRecording";
import type { CompetitionDoc, CompetitionEntrant, LeagueDoc, OnlineSetup, Standing } from "./types";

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

function isHomeLeagueOf(team: Team | undefined, leagueId: string): boolean {
  const home = team?.club?.league;
  if (!home) return false;
  return home.leagueId === leagueId || home.history.some((season) => season.leagueId === leagueId);
}

export function isClubSeason(league: LeagueDoc): boolean {
  return league.entrants.some((entrant) => isHomeLeagueOf(entrantTeam(entrant), league.id));
}

export function canStartOffSeason(league: LeagueDoc): boolean {
  return (
    league.status === "complete" &&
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

export function closedBy(league: LeagueDoc, entrant: CompetitionEntrant): boolean {
  return league.online === undefined || entrant.computerCoached === true || entrant.ownerUid === league.organizerUid;
}

function rngFrom(random: Random): RNGService {
  return new RNGService(Math.floor(random() * 2 ** 31));
}

interface Closing {
  rng: RNGService;
  places: ReadonlyMap<string, PlayOffFinish>;
}

function awardPlayOff(team: Team, finish: PlayOffFinish | undefined): void {
  if (finish) team.treasury += PLAY_OFF_PRIZES[finish];
  const champion = finish === "champion";
  if (team.trophy && !champion) {
    team.rerolls = Math.max(0, team.rerolls - 1);
    delete team.trophy;
  }
  if (!champion || team.trophy) return;
  team.rerolls += 1;
  team.trophy = true;
}

async function playOffPlacesOf(league: LeagueDoc): Promise<ReadonlyMap<string, PlayOffFinish>> {
  if (!league.playOffsId) return new Map();
  const playOffs = await getCompetition("tournament", league.playOffsId);
  if (playOffs?.type !== "tournament") return new Map();
  if (playOffs.status !== "complete") throw new Error("Finish the play-offs before the off-season.");
  return playOffPlaces(playOffs);
}

function assertPostGameDone(teams: readonly Team[], places: ReadonlyMap<string, PlayOffFinish>): void {
  if (places.size === 0) return;
  const waiting = teams.filter((team) => !team.computerCoached && hasBlockingPendingDevelopment(team));
  if (waiting.length > 0)
    throw new Error(
      `Finish ${waiting.map((team) => team.name).join(", ")}'s post-game steps on the team sheet before the prizes are paid.`
    );
}

async function closeTeamSeason(league: LeagueDoc, team: Team, { rng, places }: Closing): Promise<void> {
  if (league.playOffsId !== undefined && team.activeCompetitionId === league.playOffsId)
    delete team.activeCompetitionId;
  awardPlayOff(team, places.get(team.id));
  closeSeason(team, rng, leagueSeason(league));
  const entrant = league.entrants.find((each) => each.teamId === team.id);
  const pending = pendingRedraftFor(
    league,
    league.standings.find((standing) => standing.entrantId === entrant?.id)
  );
  if (team.computerCoached) {
    redraftComputerTeam(team, (settled) => pendingRedraftBudget(settled, pending), rng);
  } else {
    team.pendingRedraft = pending;
  }
  await saveTeam(team);
}

async function closeEntrantSeason(
  league: LeagueDoc,
  entrant: CompetitionEntrant,
  closing: Closing
): Promise<string | undefined> {
  const team = entrantTeam(entrant);
  if (!team) return league.online ? undefined : entrant.id;
  await closeTeamSeason(league, team, closing);
  return team.computerCoached ? entrant.id : undefined;
}

function ownLock(league: LeagueDoc, lock: string | undefined): boolean {
  return [undefined, league.id, league.playOffsId].includes(lock);
}

function isBusy(team: Team, league: LeagueDoc): boolean {
  if (!ownLock(league, team.activeCompetitionId)) return true;
  return team.pendingRedraft !== undefined && team.pendingRedraft.leagueId !== league.id;
}

function busyElsewhere(league: LeagueDoc): Team[] {
  return league.entrants.flatMap((entrant) => {
    const team = closedBy(league, entrant) ? entrantTeam(entrant) : undefined;
    return team && isBusy(team, league) ? [team] : [];
  });
}

function assertFree(teams: readonly Team[]): void {
  if (teams.length > 0)
    throw new Error(
      `${teams.map((team) => team.name).join(", ")} must finish another competition or redraft first.`
    );
}

const DAY = 24 * 60 * 60 * 1000;

function offSeasonDeadline(league: LeagueDoc, deadlineDays: number | undefined): number | undefined {
  if (!league.online) return undefined;
  if (!deadlineDays) throw new Error("Set a redraft deadline for the coaches.");
  return Date.now() + deadlineDays * DAY;
}

export async function startOffSeason(
  league: LeagueDoc,
  { random = Math.random, deadlineDays }: { random?: Random; deadlineDays?: number } = {}
): Promise<LeagueDoc> {
  if (!canStartOffSeason(league)) throw new Error("This league cannot start an off-season.");
  const deadline = offSeasonDeadline(league, deadlineDays);
  const places = await playOffPlacesOf(league);
  assertFree(busyElsewhere(league));
  assertPostGameDone(
    league.entrants.flatMap((entrant) => (closedBy(league, entrant) ? (entrantTeam(entrant) ?? []) : [])),
    places
  );
  const closing: Closing = { rng: rngFrom(random), places };
  const closingEntrants = league.entrants.filter((each) => closedBy(league, each));
  const redrafted: string[] = [];
  for (const entrant of closingEntrants) {
    const done = await closeEntrantSeason(league, entrant, closing);
    if (done) redrafted.push(done);
  }
  const updated: LeagueDoc = {
    ...league,
    offSeason: { redrafted, ...(deadline !== undefined && { deadline }) },
    updatedAt: Date.now(),
  };
  await saveCompetition(updated);
  return updated;
}

export async function beginRedraft(
  league: LeagueDoc,
  teamId: string,
  random: Random = Math.random
): Promise<Team> {
  const team = getTeamById(teamId);
  if (!team) throw new Error("That team is not in your library.");
  if (team.pendingRedraft?.leagueId === league.id) return team;
  if (!league.offSeason || league.nextSeasonId)
    throw new Error("This league is not in its off-season.");
  assertFree(isBusy(team, league) ? [team] : []);
  const places = await playOffPlacesOf(league);
  assertPostGameDone([team], places);
  await closeTeamSeason(league, team, { rng: rngFrom(random), places });
  return team;
}

async function storedLeague(leagueId: string): Promise<LeagueDoc> {
  const league = await findCompetitionById(leagueId);
  if (league?.type !== "league" || !league.offSeason)
    throw new Error("That league is not in its off-season.");
  return league;
}

function markRedrafted(league: LeagueDoc, entrantId: string): Promise<CompetitionDoc> {
  return updateCompetition("league", league.id, (latest) =>
    latest.type === "league" && latest.offSeason
      ? {
          ...latest,
          offSeason: {
            ...latest.offSeason,
            redrafted: [...new Set([...latest.offSeason.redrafted, entrantId])],
          },
        }
      : null
  );
}

export async function confirmLeagueRedraft(teamId: string, choice: RedraftChoice): Promise<void> {
  const team = getTeamById(teamId);
  const pending = team?.pendingRedraft;
  if (!team || !pending) throw new Error("No redraft is waiting.");
  if (hasBlockingPendingDevelopment(team))
    throw new Error(`Finish ${team.name}'s post-game steps on its team sheet first.`);
  const league = await storedLeague(pending.leagueId);
  const entrant = league.entrants.find((each) => each.teamId === teamId);
  if (!entrant) throw new Error(`${team.name} is not in ${league.name}.`);
  const redrafted = structuredClone(team);
  const refusal = applyRedraft(redrafted, choice, pendingRedraftBudget(team, pending));
  if (refusal) throw new Error(refusal);
  await markRedrafted(league, entrant.id);
  delete redrafted.pendingRedraft;
  redrafted.activeCompetitionId = league.id;
  await saveTeam(redrafted);
}

function stillPlaying(league: LeagueDoc, entrant: CompetitionEntrant): boolean {
  if (league.offSeason?.dropped?.includes(entrant.id)) return false;
  return league.online !== undefined || entrantTeam(entrant) !== undefined;
}

export function waitingForRedraft(league: LeagueDoc): CompetitionEntrant[] {
  const redrafted = new Set(league.offSeason?.redrafted);
  return league.entrants.filter(
    (entrant) => !redrafted.has(entrant.id) && stillPlaying(league, entrant)
  );
}

export function deadlinePassed(league: LeagueDoc, now = Date.now()): boolean {
  const deadline = league.offSeason?.deadline;
  return deadline !== undefined && now > deadline;
}

export async function dropFromNextSeason(league: LeagueDoc, entrantId: string): Promise<CompetitionDoc> {
  if (!deadlinePassed(league)) throw new Error("Wait for the redraft deadline before dropping a team.");
  return updateCompetition("league", league.id, (latest) =>
    latest.type === "league" && latest.offSeason
      ? {
          ...latest,
          offSeason: {
            ...latest.offSeason,
            dropped: [...new Set([...(latest.offSeason.dropped ?? []), entrantId])],
          },
          updatedAt: Date.now(),
        }
      : null
  );
}

export function extendRedraftDeadline(league: LeagueDoc, days: number): Promise<CompetitionDoc> {
  return updateCompetition("league", league.id, (latest) =>
    latest.type === "league" && latest.offSeason
      ? {
          ...latest,
          offSeason: {
            ...latest.offSeason,
            deadline: Math.max(Date.now(), latest.offSeason.deadline ?? 0) + days * DAY,
          },
          updatedAt: Date.now(),
        }
      : null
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

function returning(league: LeagueDoc): CompetitionEntrant[] {
  return league.entrants.filter((entrant) => stillPlaying(league, entrant));
}

function nextSeasonTeams(league: LeagueDoc): Team[] {
  return returning(league).flatMap((entrant) => entrantTeam(entrant) ?? []);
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

async function localNextSeason(league: LeagueDoc, rules: CompetitionRules): Promise<CompetitionDoc> {
  for (const team of nextSeasonTeams(league)) await clearActiveCompetition(team.id, league.id);
  return createCompetition({
    ...rules,
    organizerUid: league.organizerUid,
    entrants: nextSeasonTeams(league).map((team) => ({ team, ownerUid: league.organizerUid })),
  });
}

async function onlineNextSeason(
  league: LeagueDoc,
  rules: CompetitionRules,
  online: OnlineSetup
): Promise<CompetitionDoc> {
  const entrants = seedEntrants(
    returning(league).map((entrant) => {
      const kept = { ...entrant };
      delete kept.withdrawn;
      return kept;
    })
  );
  if (entrants.length < 2) throw new Error("A league needs at least two teams.");
  const next = buildCompetition({
    rules,
    organizerUid: league.organizerUid,
    entrants,
    status: "active",
    online: { ...online, places: entrants.length, startedAt: Date.now() },
  });
  await saveCompetition(next);
  await lockTeams(
    returning(league)
      .filter((entrant) => closedBy(league, entrant))
      .flatMap((entrant) => entrantTeam(entrant) ?? []),
    next.id
  );
  return next;
}

export async function startNextSeason(league: LeagueDoc): Promise<LeagueDoc> {
  if (!league.offSeason || league.nextSeasonId)
    throw new Error("This league has no off-season to finish.");
  const waiting = waitingForRedraft(league);
  if (waiting.length > 0)
    throw new Error(`Still waiting for ${waiting.map((entrant) => entrant.name).join(", ")} to redraft.`);
  const season = leagueSeason(league) + 1;
  const rules = nextSeasonRules(league, season);
  const created = league.online
    ? await onlineNextSeason(league, rules, league.online)
    : await localNextSeason(league, rules);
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
