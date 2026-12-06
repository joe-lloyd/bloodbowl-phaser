import { fixtureValue } from "../../src/testing/fixtureValue";
import { beforeEach, describe, expect, it } from "vitest";
import {
  computeStandings,
  generateRoundRobin,
  generateSingleElimination,
} from "../../src/competition/logic";
import {
  getCompetition,
  saveCompetition,
} from "../../src/competition/repository";
import {
  recordCompetitionFixture,
  withdrawFromCompetition,
} from "../../src/competition/resultRecording";
import { getTeamById, saveTeams } from "../../src/game/managers/TeamManager";
import { type Team } from "../../src/types/Team";
import {
  type CompetitionDoc,
  type CompetitionEntrant,
  type CompetitionFixture,
  type LeagueDoc,
  type TournamentDoc,
} from "../../src/competition/types";

beforeEach(() => {
  localStorage.clear();
});

const entrants = (count: number): CompetitionEntrant[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `e${String(index + 1)}`,
    teamId: `team${String(index + 1)}`,
    ownerUid: null,
    name: `Team ${String(index + 1)}`,
    rosterName: "Human",
    seed: index + 1,
  }));

async function league(count: number): Promise<LeagueDoc> {
  const list = entrants(count);
  const fixtures = generateRoundRobin(list);
  const doc: LeagueDoc = {
    id: "season",
    type: "league",
    name: "Season",
    organizerUid: null,
    participantUids: [],
    status: "active",
    entrants: list,
    fixtures,
    standings: computeStandings(list, fixtures),
    points: { win: 3, draw: 1, loss: 0 },
    createdAt: 1,
    updatedAt: 1,
  };
  await saveCompetition(doc);
  return doc;
}

async function cup(): Promise<TournamentDoc> {
  const list = entrants(4);
  const fixtures = generateSingleElimination(list);
  const doc: TournamentDoc = {
    id: "cup",
    type: "tournament",
    format: "single-elimination",
    name: "Cup",
    organizerUid: null,
    participantUids: [],
    status: "active",
    entrants: list,
    fixtures,
    standings: computeStandings(list, fixtures),
    createdAt: 1,
    updatedAt: 1,
  };
  await saveCompetition(doc);
  return doc;
}

async function reportSemiThenWithdraw(draw: TournamentDoc) {
  const semi = fixtureValue(draw.fixtures.find((f) => has(f)));
  await report(draw, semi, ...winsFor(semi));
  await withdraw(draw, "e1");
  return semi;
}

const has = (fixture: CompetitionFixture) =>
  [fixture.homeEntrantId, fixture.awayEntrantId].includes("e1");

const opponentOfE1 = (fixture: CompetitionFixture) =>
  fixture.homeEntrantId === "e1" ? fixture.awayEntrantId : fixture.homeEntrantId;

const winsFor = (fixture: CompetitionFixture): [number, number] =>
  fixture.homeEntrantId === "e1" ? [2, 0] : [0, 2];

const losesTo = (fixture: CompetitionFixture): [number, number] =>
  fixture.homeEntrantId === "e1" ? [0, 2] : [2, 0];

const isE1GameOtherThan = (played: CompetitionFixture) => (fixture: CompetitionFixture) =>
  has(fixture) && fixture.id !== played.id;

const isOpeningGameOtherThan = (semi: CompetitionFixture) => (fixture: CompetitionFixture) =>
  fixture.round === 1 && fixture.id !== semi.id;

const championOf = (competition: CompetitionDoc) =>
  competition.type === "tournament" ? competition.championEntrantId : undefined;

const report = (
  doc: LeagueDoc | TournamentDoc,
  fixture: CompetitionFixture,
  home: number,
  away: number
) =>
  recordCompetitionFixture(
  { context: { competitionType: doc.type,competitionId: doc.id,fixtureId: fixture.id },homeScore: home,awayScore: away }  );

const withdraw = (doc: LeagueDoc | TournamentDoc, entrantId: string) =>
  withdrawFromCompetition(
    { competitionType: doc.type, competitionId: doc.id },
    entrantId
  );

describe("a league team that withdraws", () => {
  it("keeps its played game in the table and walks over the rest", async () => {
    const season = await league(4);
    const played = fixtureValue(season.fixtures.find((f) => has(f)));

    await report(season, played, ...losesTo(played));
    const after = await withdraw(season, "e1");

    const left = after.fixtures.filter(isE1GameOtherThan(played));
    expect(left).toHaveLength(2);
    for (const fixture of left) {
      expect(fixture.status).toBe("complete");
      expect(fixture.result).toMatchObject({
        homeScore: 0,
        awayScore: 0,
        winnerEntrantId: opponentOfE1(fixture),
        walkover: { withdrawnEntrantIndex: 0 },
      });
    }

    const table = new Map(after.standings.map((s) => [s.entrantId, s]));
    expect(table.get("e1")).toMatchObject({ played: 1, losses: 1, points: 0 });
    const beatE1 = fixtureValue(opponentOfE1(played));
    expect(table.get(beatE1)).toMatchObject({ played: 1, wins: 1, points: 3 });
    const others = ["e2", "e3", "e4"].filter((id) => id !== beatE1);
    for (const id of others)
      expect(table.get(id)).toMatchObject({ played: 0, points: 0 });
    expect(after.status).toBe("active");
  });

  it("lets the league finish once the other games are played", async () => {
    const season = await league(4);
    await withdraw(season, "e2");
    let latest = fixtureValue(await getCompetition("league", season.id));
    const unfinished = latest.fixtures.filter((candidate) => candidate.status !== "complete");
    for (const fixture of unfinished) {
      latest = await report(latest, fixture, 1, 0);
    }
    expect(latest.status).toBe("complete");
    expect(fixtureValue(await getCompetition("league", season.id)).status).toBe("complete");
  });

  it("closes every game of a large league, more than one write holds", async () => {
    const season = await league(12);
    const after = await withdraw(season, "e5");
    const walkovers = after.fixtures.filter((f) => f.result?.walkover);
    expect(walkovers).toHaveLength(11);
    expect(
      fixtureValue((await getCompetition("league", season.id))).fixtures.filter(
        (f) => f.result?.walkover
      )
    ).toHaveLength(11);
  });
});

describe("a cup team that withdraws", () => {
  it("sends its opponent through", async () => {
    const draw = await cup();
    const first = fixtureValue(draw.fixtures.find((f) => has(f)));
    const rival = fixtureValue(opponentOfE1(first));
    const after = await withdraw(draw, "e1");
    const final = fixtureValue(after.fixtures.find((f) => f.id === first.nextFixtureId));
    expect([final.homeEntrantId, final.awayEntrantId]).toContain(rival);
  });

  it("walks over a game whose opponent arrives after the withdrawal", async () => {
    const draw = await cup();

    const semi = await reportSemiThenWithdraw(draw);

    const other = fixtureValue(
      fixtureValue(await getCompetition("tournament", draw.id)).fixtures.find(
        isOpeningGameOtherThan(semi)
      )
    );
    const after = await report(draw, other, 3, 1);
    const final = fixtureValue(after.fixtures.find((f) => f.id === semi.nextFixtureId));
    expect(final.status).toBe("complete");
    expect(final.result?.walkover).toEqual({ withdrawnEntrantIndex: 0 });
    expect(final.result?.winnerEntrantId).toBe(other.homeEntrantId);
    expect(after.status).toBe("complete");
    expect(championOf(after)).toBe(other.homeEntrantId);
  });

  it("frees every team when a walkover finishes the cup", async () => {
    const draw = await cup();
    saveTeams(
      draw.entrants.map(
        (entrant) =>
          ({
            id: entrant.teamId,
            name: entrant.name,
            rosterName: "Human",
            players: [],
            activeCompetitionId: draw.id,
          }) as unknown as Team
      )
    );
    const semi = await reportSemiThenWithdraw(draw);
    const other = fixtureValue(draw.fixtures.find(isOpeningGameOtherThan(semi)));

    await report(draw, other, 3, 1);

    for (const entrant of draw.entrants)
      expect(getTeamById(entrant.teamId)?.activeCompetitionId).toBeUndefined();
  });
});
