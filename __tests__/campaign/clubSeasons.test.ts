import { fixtureValue } from "../../src/testing/fixtureValue";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { env } from "node:process";
import { describe, expect, it } from "vitest";

import { createComputerTeam } from "../fixtures/computerTeam";
import { homeLeagueOf, startSeason } from "../../src/competition/homeLeague";
import {
  finishSeason,
  playOffPlaces,
  startPlayOffs,
} from "../../src/competition/seasonEnd";
import { getCompetition } from "../../src/competition/repository";
import { clubRedraftBudget, confirmRedraft } from "../../src/competition/offSeason";
import { manageComputerTeam } from "../../src/competition/computerTeams";
import { CLUB_REDRAFT_CAP, computerRedraftChoice } from "../../src/game/rules/redraft";
import { simulateFixture } from "../../src/competition/simulateFixture";
import type { CompetitionDoc, LeagueDoc } from "../../src/competition/types";
import { getTeamById, saveTeam } from "../../src/game/managers/TeamManager";
import { RNGService } from "../../src/services/rng/RNGService";
import { RosterName, type SeasonRecord, type Team, calculateTeamValue } from "../../src/types/Team";

const SEASONS = Number(env["CLUB_SEASONS_COUNT"] ?? "4");
const SEASON_GAME_TYPES = ["sevens", "street-bowl", "beach-bowl"] as const;

interface Finding {
  where: string;
  rule: string;
  detail: string;
}

interface SeasonReport {
  record: SeasonRecord;
  rivals: { name: string; roster: string; arrival: "returning" | "back" | "new"; teamValue: number }[];
  club: { teamValue: number; treasury: number; players: number; spp: number };
  redraft: { budget: number; teamValue: number; treasury: number; players: number; lost: number };
  table: { name: string; points: number; played: number }[];
  playOffs: { name: string; finish: string }[];
}

const findings: Finding[] = [];
const engineFindings: Finding[] = [];
const seasons: SeasonReport[] = [];
const coachRng = new RNGService(20_261_126);
const random = () => (coachRng.rollDie(1000) - 1) / 1000;
let nextSeed = 1;

function note(where: string, rule: string, detail: string): void {
  findings.push({ where, rule, detail });
}

function mustLoad(id: string): Team {
  return fixtureValue(getTeamById(id));
}

function foundPlayerClub(): Team {
  const club = createComputerTeam({
    rosterName: RosterName.HUMAN,
    name: "Altdorf Anvils",
    primaryColour: 0x8e1b1b,
    advancementMode: "advanced-league",
  });
  club.club = {};
  void saveTeam(club);
  return club;
}

async function playOut(competition: CompetitionDoc): Promise<CompetitionDoc> {
  for (let guard = 0; guard < 80; guard++) {
    const latest = fixtureValue(await getCompetition(competition.type, competition.id));
    const fixture = latest.fixtures.find((candidate) => candidate.status === "ready");
    if (!fixture) {
      const open = latest.fixtures.filter((candidate) => candidate.status !== "complete");
      if (open.length > 0)
        note(latest.name, "season-stuck", open.map((candidate) => `${candidate.id}:${candidate.status}`).join(", "));
      return latest;
    }
    const where = `${latest.name} ${fixture.id}`;
    try {
      const outcome = await simulateFixture(latest, fixture.id, { seed: nextSeed++, rng: coachRng });
      for (const finding of outcome.recording.findings)
        engineFindings.push({ where, rule: `match-${finding.kind}`, detail: `${finding.key}: ${finding.message}` });
    } catch (cause) {
      note(where, "simulation-failed", String(cause instanceof Error ? cause.stack : cause));
      return latest;
    }
  }
  note(competition.name, "season-stuck", "fixtures never finished");
  return competition;
}

function arrivals(previousRivals: Set<string>, everSeen: Set<string>, rivalIds: string[]): SeasonReport["rivals"] {
  return rivalIds.map((id) => {
    const team = mustLoad(id);
    let arrival: SeasonReport["rivals"][number]["arrival"] = "new";
    if (previousRivals.has(id)) arrival = "returning";
    else if (everSeen.has(id)) arrival = "back";
    return { name: team.name, roster: team.rosterName, arrival, teamValue: calculateTeamValue(team) };
  });
}

async function redraftClub(clubId: string): Promise<SeasonReport["redraft"]> {
  const before = mustLoad(clubId);
  manageComputerTeam(before, coachRng);
  await saveTeam(before);
  const team = mustLoad(clubId);
  const budget = fixtureValue(clubRedraftBudget(team));
  await confirmRedraft(clubId, computerRedraftChoice(team, budget));
  const after = mustLoad(clubId);
  return {
    budget,
    teamValue: calculateTeamValue(after),
    treasury: after.treasury,
    players: after.players.length,
    lost: team.players.length - after.players.length,
  };
}

function checkSeasonStart(where: string, league: LeagueDoc, clubId: string): void {
  if (league.entrants.length !== 8) note(where, "entrants", `${String(league.entrants.length)} entrants`);
  const ids = new Set(league.entrants.map((entrant) => entrant.teamId));
  if (ids.size !== 8) note(where, "duplicate-entrant", [...ids].join(", "));
  if (!ids.has(clubId)) note(where, "club-missing", "the club is not in its own league");
}

function checkSeasonEnd(where: string, league: CompetitionDoc, clubId: string): void {
  if (league.status !== "complete") note(where, "not-complete", league.status);
  for (const entrant of league.entrants) {
    const team = mustLoad(entrant.teamId);
    if (team.activeCompetitionId) note(where, "lock-kept", `${team.name} is still locked`);
    if ((team.pendingDevelopment ?? []).length > 0 && team.id !== clubId)
      note(where, "computer-pending", `${team.name} left ${String(team.pendingDevelopment?.length)} choices open`);
  }
}

interface RivalState {
  previousRivals: Set<string>;
  everSeen: Set<string>;
}

function checkRivals(where: string, season: number, rivals: SeasonReport["rivals"]): void {
  for (const rival of rivals) {
    if (rival.arrival !== "new" && rival.teamValue > CLUB_REDRAFT_CAP)
      note(where, "over-cap", `${rival.name} starts at ${String(rival.teamValue)}`);
  }
  const returning = rivals.filter((rival) => rival.arrival === "returning").length;
  if (season > 1 && returning !== 4)
    note(where, "returning", `${String(returning)} returning rivals`);
}

function checkTrophy(where: string, team: Team, places: ReturnType<typeof playOffPlaces>): void {
  const champion = [...places].find(([, finish]) => finish === "champion")?.[0];
  if (homeLeagueOf(team).trophyHolderId !== champion)
    note(where, "trophy", `held by ${String(homeLeagueOf(team).trophyHolderId)}, champion ${String(champion)}`);
}

function checkHistory(where: string, season: number, team: Team): void {
  if (homeLeagueOf(team).history.length !== season)
    note(where, "history", `${String(homeLeagueOf(team).history.length)} seasons recorded`);
}

function writeReport(output: string | undefined, report: unknown): void {
  if (!output) return;
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(report, null, 2));
}

async function playSeason(clubId: string, season: number, state: RivalState): Promise<boolean> {
  const where = `season ${String(season)}`;
  const gameType = fixtureValue(SEASON_GAME_TYPES[(season - 1) % SEASON_GAME_TYPES.length]);
  const league = await startSeason(clubId, { format: { kind: "single", gameType }, difficulty: "standard", organizerUid: null }, random);
  checkSeasonStart(where, league, clubId);
  const rivalIds = league.entrants.map((entrant) => entrant.teamId).filter((id) => id !== clubId);
  const rivals = arrivals(state.previousRivals, state.everSeen, rivalIds);
  checkRivals(where, season, rivals);
  const finished = await playOut(league);
  if (finished.status !== "complete") {
    note(where, "not-complete", finished.status);
    return false;
  }
  const playOffs = await playOut(await startPlayOffs(clubId, null));
  if (playOffs.type !== "tournament" || playOffs.status !== "complete") {
    note(where, "play-offs-unfinished", playOffs.status);
    return false;
  }
  const places = playOffPlaces(playOffs);
  const record = await finishSeason(clubId, random);
  checkSeasonEnd(where, finished, clubId);
  checkSeasonEnd(`${where} play-offs`, playOffs, clubId);
  const team = mustLoad(clubId);
  const redraft = await redraftClub(clubId);
  seasons.push({
    redraft,
    record,
    rivals,
    club: {
      teamValue: calculateTeamValue(team),
      treasury: team.treasury,
      players: team.players.length,
      spp: team.players.reduce((sum, player) => sum + player.spp, 0),
    },
    table: finished.standings.map((standing) => ({
      name: fixtureValue(finished.entrants.find((entrant) => entrant.id === standing.entrantId)).name,
      points: standing.points,
      played: standing.played,
    })),
    playOffs: [...places].map(([teamId, finish]) => ({ name: mustLoad(teamId).name, finish })),
  });
  checkTrophy(where, team, places);
  checkHistory(where, season, team);
  state.previousRivals = new Set(rivalIds);
  for (const id of rivalIds) state.everSeen.add(id);
  return true;
}

async function playSeasons(clubId: string): Promise<void> {
  const state: RivalState = { previousRivals: new Set(), everSeen: new Set() };
  for (let season = 1; season <= SEASONS; season++) {
    const played = await playSeason(clubId, season, state);
    if (!played) break;
  }
}

describe.runIf(env["CLUB_SEASONS"] === "1")("club league seasons", () => {
  it("plays a club through several seasons with rotating rivals", async () => {
    localStorage.clear();
    const club = foundPlayerClub();
    await playSeasons(club.id);

    writeReport(env["CLUB_SEASONS_OUT"], { findings, engineFindings, seasons });
    console.log(
      `club seasons: ${String(seasons.length)} seasons, finishes ${seasons.map((report) => report.record.position).join(", ")}, engine findings ${String(engineFindings.length)}`
    );
    expect(seasons).toHaveLength(SEASONS);
    expect(findings).toEqual([]);
  }, 3_600_000);
});
