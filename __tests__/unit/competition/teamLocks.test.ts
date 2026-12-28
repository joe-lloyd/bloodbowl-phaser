import { beforeEach, expect, it } from "vitest";

import { saveCompetition } from "../../../src/competition/repository";
import { claimOwnEntries, releaseFinishedEntries, releaseStaleRedrafts } from "../../../src/competition/teamLocks";
import type { CompetitionEntrant, CompetitionFixture, LeagueDoc, TournamentDoc } from "../../../src/competition/types";
import { getTeamById, saveTeam } from "../../../src/game/managers/TeamManager";
import type { PendingRedraft, Team } from "../../../src/types/Team";
import { createHumanTeam } from "../../fixtures/teams";
import { club, cup, smallLeague } from "../../utils/smallCompetitions";

const TEAM = "a";
const POINTS = { win: 3, draw: 1, loss: 0 };
const offSeason = { redrafted: [] };

async function saved(change: Partial<Team>): Promise<void> {
  await saveTeam({ ...createHumanTeam(), id: TEAM, ...change });
}

const played = (fixture: CompetitionFixture): CompetitionFixture => ({
  ...fixture,
  status: "complete",
  result: { homeScore: 1, awayScore: 0, winnerEntrantId: TEAM, completedAt: 1 },
});

async function league(change: Partial<LeagueDoc>): Promise<LeagueDoc> {
  const running = smallLeague([TEAM, "b"], POINTS);
  const fixtures = change.status === "complete" ? running.fixtures.map((fixture) => played(fixture)) : running.fixtures;
  const doc = { ...running, fixtures, ...change };
  await saveCompetition(doc);
  return doc;
}

const entrants = (change: Partial<CompetitionEntrant>) => [{ ...club(TEAM, 1), ...change }, club("b", 2)];
const nextSeason = { id: "next", previousSeasonId: "league" };
const lock = () => getTeamById(TEAM)?.activeCompetitionId;

beforeEach(() => {
  localStorage.clear();
});

it.each<{ when: string; now: Partial<LeagueDoc>; next?: Partial<LeagueDoc>[]; held: string | undefined }>([
  { when: "it still plays", now: {}, held: "league" },
  { when: "it withdrew", now: { entrants: entrants({ withdrawn: true }) }, held: undefined },
  { when: "it is no longer entered", now: { entrants: [club("b", 1)] }, held: undefined },
  { when: "the league is over", now: { status: "complete" }, held: undefined },
  { when: "the league waits for its next season", now: { status: "complete", offSeason }, held: "league" },
  {
    when: "it withdrew, and the league waits for its next season",
    now: { status: "complete", offSeason, entrants: entrants({ withdrawn: true }) },
    held: "league",
  },
  {
    when: "it was dropped from the next season",
    now: { status: "complete", offSeason: { redrafted: [], dropped: [TEAM] } },
    held: undefined,
  },
  {
    when: "another team was dropped from the next season",
    now: { status: "complete", offSeason: { redrafted: [], dropped: ["b"] } },
    held: "league",
  },
  {
    when: "the next season has begun",
    now: { status: "complete", offSeason, nextSeasonId: "next" },
    next: [{}],
    held: "next",
  },
  {
    when: "the next season has begun without it",
    now: { status: "complete", offSeason, nextSeasonId: "next" },
    next: [{ entrants: [club("b", 1), club("c", 2)] }],
    held: undefined,
  },
  {
    when: "it withdrew from the next season",
    now: { status: "complete", offSeason, nextSeasonId: "next" },
    next: [{ entrants: entrants({ withdrawn: true }) }],
    held: undefined,
  },
  {
    when: "the next season is over too",
    now: { status: "complete", offSeason, nextSeasonId: "next" },
    next: [{ status: "complete" }],
    held: undefined,
  },
  { when: "the next season was deleted", now: { status: "complete", offSeason, nextSeasonId: "next" }, held: undefined },
])("a team held by a league: $when → $held", async ({ now, next = [], held }) => {
  await saved({ activeCompetitionId: "league" });
  await league(now);
  for (const season of next) await league({ ...nextSeason, ...season });
  await releaseFinishedEntries();
  expect(lock()).toBe(held);
});

it.each([
  { who: "a computer team", change: { computerCoached: true, activeCompetitionId: "league" }, held: "league" },
  { who: "a team whose league cannot be found", change: { activeCompetitionId: "unknown" }, held: "unknown" },
] as const)("leaves $who alone", async ({ change, held }) => {
  await saved(change);
  await league({ status: "complete" });
  await releaseFinishedEntries();
  expect(lock()).toBe(held);
});

it("releases a team when its cup is over", async () => {
  await saved({ activeCompetitionId: "cup" });
  const running = cup([TEAM, "b"]);
  const over: TournamentDoc = {
    ...running,
    status: "complete",
    championEntrantId: TEAM,
    fixtures: running.fixtures.map((fixture) => played(fixture)),
  };
  await saveCompetition(over);
  await releaseFinishedEntries();
  expect(lock()).toBeUndefined();
});

const pendingRedraft: PendingRedraft = {
  leagueId: "league", season: 1, draftBudget: 600_000, played: 1, wins: 1, draws: 0,
};

it.each<{ when: string; now: Partial<LeagueDoc>; kept: PendingRedraft | undefined }>([
  { when: "the league waits for its next season", now: { status: "complete", offSeason }, kept: pendingRedraft },
  { when: "the next season began without it", now: { status: "complete", offSeason, nextSeasonId: "next" }, kept: undefined },
])("keeps a redraft only while it counts: $when", async ({ now, kept }) => {
  await saved({ pendingRedraft });
  await league(now);
  await releaseStaleRedrafts();
  expect(getTeamById(TEAM)?.pendingRedraft).toEqual(kept);
});

const own = { ownerUid: "amy" };

it.each<{
  when: string;
  team?: Partial<Team>;
  entry?: Partial<CompetitionEntrant>;
  now?: Partial<LeagueDoc>;
  uid?: string;
  held: string | undefined;
}>([
  { when: "it is free", held: "next" },
  { when: "last season still holds it", team: { activeCompetitionId: "league" }, held: "next" },
  { when: "another cup holds it", team: { activeCompetitionId: "cup" }, held: "cup" },
  { when: "someone else entered it", entry: { ownerUid: "bob" }, held: undefined },
  { when: "it withdrew", entry: { ...own, withdrawn: true }, held: undefined },
  { when: "a computer plays it", team: { computerCoached: true }, held: undefined },
  { when: "the league has not begun", now: { status: "draft" }, held: undefined },
  { when: "nobody is signed in", uid: "", held: undefined },
])("a coach's own entry holds the team: $when → $held", async ({ team = {}, entry = own, now = {}, uid = "amy", held }) => {
  await saved(team);
  await claimOwnEntries(await league({ ...nextSeason, entrants: entrants(entry), ...now }), uid);
  expect(lock()).toBe(held);
});

it("skips an entry whose team is on another device", async () => {
  const doc = await league({ ...nextSeason, entrants: entrants(own) });
  await claimOwnEntries(doc, "amy");
  expect(getTeamById(TEAM)).toBeUndefined();
});
