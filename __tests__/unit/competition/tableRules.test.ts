import { describe, expect, it } from "vitest";
import {
  computeStandings,
  generateRoundRobin,
  recordLeagueResult,
  recordTournamentResult,
  seedEntrants,
  withResultsFromFixtures,
} from "../../../src/competition/logic";
import type { CompetitionFixture, FixtureResult, LeagueDoc, PenaltyShootout, TournamentDoc } from "../../../src/competition/types";
import { club, cup, smallLeague } from "../../utils/smallCompetitions";

type Sides = readonly [home: string, away: string | null];

const game = (id: string, [homeEntrantId, awayEntrantId]: Sides, result?: Omit<FixtureResult, "completedAt">): CompetitionFixture => ({
  id, round: 1, order: 1, homeEntrantId, awayEntrantId,
  status: result ? "complete" : "ready",
  ...(result && { result: { ...result, completedAt: 1 } }),
});

const goalsOf = (entrantId: string | null) => (entrantId === "a" ? 2 : 1);

const twoOneNothing = { win: 2, draw: 1, loss: 0 };

describe("the table", () => {
  it("adds up goals and points, and leaves out free passes, walkovers and games still to play", () => {
    const clubs = [club("reds", 1), club("blues", 2), club("greens", 3), club("golds", 4)];
    const fixtures = [
      game("1", ["reds", "blues"], { homeScore: 3, awayScore: 1 }),
      game("2", ["reds", "greens"], { homeScore: 0, awayScore: 0 }),
      game("3", ["blues", "greens"], { homeScore: 2, awayScore: 4 }),
      game("4", ["golds", null], { homeScore: 0, awayScore: 0, bye: true, winnerEntrantId: "golds" }),
      game("5", ["golds", "reds"], { homeScore: 0, awayScore: 0, walkover: { withdrawnEntrantIndex: 3 }, winnerEntrantId: "reds" }),
      game("6", ["blues", "golds"]),
      game("7", ["reds", "strangers"], { homeScore: 9, awayScore: 0 }),
    ];
    expect(computeStandings(clubs, fixtures, { win: 3, draw: 1, loss: 1 })).toEqual([
      { entrantId: "greens", played: 2, wins: 1, draws: 1, losses: 0, scoreFor: 4, scoreAgainst: 2, scoreDifference: 2, points: 4 },
      { entrantId: "reds", played: 2, wins: 1, draws: 1, losses: 0, scoreFor: 3, scoreAgainst: 1, scoreDifference: 2, points: 4 },
      { entrantId: "blues", played: 2, wins: 0, draws: 0, losses: 2, scoreFor: 3, scoreAgainst: 7, scoreDifference: -4, points: 2 },
      { entrantId: "golds", played: 0, wins: 0, draws: 0, losses: 0, scoreFor: 0, scoreAgainst: 0, scoreDifference: 0, points: 0 },
    ]);
  });

  it("seeds entrants in the order they come in", () => {
    expect(seedEntrants([club("z", 9), club("a", 9)]).map(({ id, seed }) => [id, seed])).toEqual([["z", 1], ["a", 2]]);
  });

  it("puts clubs level on everything in order of name, then id", () => {
    const clubs = [club("z", 1, "Beta"), club("y", 2, "Alpha"), club("x", 3, "Alpha")];
    expect(computeStandings(clubs, []).map(({ entrantId }) => entrantId)).toEqual(["x", "y", "z"]);
  });
});

describe("recording a result", () => {
  it("counts the league's own points and finishes the league with its last game", () => {
    const league = smallLeague(["a", "b", "c"], twoOneNothing);
    const results = league.fixtures.map(({ id }) => ({ fixtureId: id, homeScore: 1, awayScore: 0 }));
    const seen: LeagueDoc["status"][] = [];
    let played = league;
    for (const result of results) {
      played = recordLeagueResult({ league: played, ...result });
      seen.push(played.status);
    }
    expect(seen).toEqual(["active", "active", "complete"]);
    expect(played.standings.map(({ entrantId, points }) => [entrantId, points])).toEqual([["c", 4], ["a", 2], ["b", 0]]);
  });

  it("crowns the leader of a round robin when its last game is played, and allows a draw", () => {
    const clubs = [club("a", 1), club("b", 2), club("c", 3)];
    let played: TournamentDoc = { ...cup(["a", "b", "c"]), format: "round-robin", fixtures: generateRoundRobin(clubs) };
    const champions: (string | undefined)[] = [];
    for (const { id, homeEntrantId, awayEntrantId } of played.fixtures) {
      played = recordTournamentResult({ tournament: played, fixtureId: id, homeScore: goalsOf(homeEntrantId), awayScore: goalsOf(awayEntrantId) });
      champions.push(played.championEntrantId);
    }
    expect(champions).toEqual([undefined, undefined, "a"]);
    expect(withResultsFromFixtures({ ...played, championEntrantId: "c" })).toMatchObject({ championEntrantId: "a" });
    expect(played.standings.map(({ entrantId, points }) => [entrantId, points])).toEqual([["a", 6], ["b", 1], ["c", 1]]);
  });

  it.each([
    { name: "a negative home score", homeScore: -1, awayScore: 0, refusal: /negative/ },
    { name: "a negative away score", homeScore: 0, awayScore: -1, refusal: /negative/ },
    { name: "half a goal at home", homeScore: 0.5, awayScore: 0, refusal: /whole numbers/ },
    { name: "half a goal away", homeScore: 0, awayScore: 0.5, refusal: /whole numbers/ },
    { name: "a game that is not in the league", homeScore: 1, awayScore: 0, fixtureId: "no-such-game", refusal: /not ready/ },
  ])("refuses $name", ({ homeScore, awayScore, fixtureId = "round-1-match-1", refusal }) => {
    const league = smallLeague(["a", "b"], twoOneNothing);
    expect(() => recordLeagueResult({ league, fixtureId, homeScore, awayScore })).toThrow(refusal);
  });

  it("refuses a second result for the same game, and a game whose clubs are not known yet", () => {
    const played = recordTournamentResult({ tournament: cup(["a", "b", "c", "d"]), fixtureId: "round-1-match-1", homeScore: 1, awayScore: 0 });
    expect(() => recordTournamentResult({ tournament: played, fixtureId: "round-1-match-1", homeScore: 0, awayScore: 1 })).toThrow(/already complete/);
    expect(() => recordTournamentResult({ tournament: played, fixtureId: "round-2-match-1", homeScore: 0, awayScore: 1 })).toThrow(/not ready/);
  });

  it.each<{ penalties: PenaltyShootout }>([{ penalties: { home: -1, away: 6 } }, { penalties: { home: 6, away: -1 } }, { penalties: { home: 2.5, away: 2.5 } }])(
    "refuses a shoot-out of $penalties.home to $penalties.away",
    ({ penalties }) => {
      expect(() => recordTournamentResult({ tournament: cup(["a", "b"]), fixtureId: "round-1-match-1", homeScore: 0, awayScore: 0, penalties })).toThrow(/five roll-offs/);
    }
  );
});

describe("rebuilding a competition from its games", () => {
  it("keeps a draft a draft, and reopens one whose last result went away", () => {
    const league = smallLeague(["a", "b"], twoOneNothing);
    const played = recordLeagueResult({ league, fixtureId: "round-1-match-1", homeScore: 1, awayScore: 0 });
    expect(withResultsFromFixtures({ ...played, standings: [], status: "active" })).toMatchObject({
      status: "complete",
      standings: [{ entrantId: played.fixtures[0]?.homeEntrantId, points: 2 }, { points: 0 }],
    });
    expect(withResultsFromFixtures({ ...played, status: "draft" }).status).toBe("draft");
    expect(withResultsFromFixtures({ ...league, status: "complete" }).status).toBe("active");
    expect(withResultsFromFixtures({ ...league, fixtures: [] }).status).toBe("active");
    expect(withResultsFromFixtures(played)).not.toHaveProperty("championEntrantId");
  });

  it("names the champion of a cup by its final, and forgets one whose final is open again", () => {
    const final = recordTournamentResult({ tournament: cup(["a", "b"]), fixtureId: "round-1-match-1", homeScore: 0, awayScore: 3 });
    const { championEntrantId: _, ...unnamed } = final;
    expect(withResultsFromFixtures(unnamed)).toMatchObject({ championEntrantId: "b" });
    expect(withResultsFromFixtures({ ...final, fixtures: cup(["a", "b"]).fixtures })).not.toHaveProperty("championEntrantId");
  });
});
