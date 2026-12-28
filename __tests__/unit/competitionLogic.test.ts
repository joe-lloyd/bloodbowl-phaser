import * as fc from "fast-check";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import {
  computeStandings,
  generateRoundRobin,
  generateSingleElimination,
  recordTournamentResult,
} from "../../src/competition/logic";
import {
  type CompetitionEntrant,
  type CompetitionFixture,
  type Standing,
  type TournamentDoc,
} from "../../src/competition/types";

function entrant(id: string, seed: number): CompetitionEntrant {
  return {
    id,
    teamId: id,
    ownerUid: null,
    name: `Team ${id}`,
    rosterName: "Human",
    seed,
  };
}

function cupOf(ids: string[]): TournamentDoc {
  const entrants = ids.map((id, index) => entrant(id, index + 1));
  return {
    id: "cup",
    type: "tournament",
    name: "Cup",
    organizerUid: null,
    participantUids: [],
    status: "active",
    format: "single-elimination",
    entrants,
    fixtures: generateSingleElimination(entrants),
    standings: [],
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("single-elimination brackets", () => {
  it("pairs deterministic seeds and advances winners to a champion", () => {
    const entrants = ["one", "two", "three", "four"].map((id, index) =>
      entrant(id, index + 1)
    );
    const fixtures = generateSingleElimination(entrants);
    expect(
      fixtures
        .slice(0, 2)
        .map((fixture) => [fixture.homeEntrantId, fixture.awayEntrantId])
    ).toEqual([
      ["one", "four"],
      ["two", "three"],
    ]);

    let tournament: TournamentDoc = {
      id: "cup",
      type: "tournament",
      name: "Cup",
      organizerUid: null,
      participantUids: [],
      status: "active",
      format: "single-elimination",
      entrants,
      fixtures,
      standings: [],
      createdAt: 1,
      updatedAt: 1,
    };
    tournament = recordTournamentResult({ tournament,fixtureId: "round-1-match-1",homeScore: 2,awayScore: 0 });
    tournament = recordTournamentResult({ tournament,fixtureId: "round-1-match-2",homeScore: 1,awayScore: 3 });
    expect(tournament.fixtures[2]).toMatchObject({
      homeEntrantId: "one",
      awayEntrantId: "three",
      status: "ready",
    });
    tournament = recordTournamentResult({ tournament,fixtureId: "round-2-match-1",homeScore: 1,awayScore: 2 });
    expect(tournament.status).toBe("complete");
    expect(tournament.championEntrantId).toBe("three");
  });

  it("sends a level game's Penalty Shoot-out winner through", () => {
    let cup = cupOf(["one", "two"]);
    cup = recordTournamentResult({
        tournament: cup,fixtureId: "round-1-match-1",homeScore: 1,awayScore: 1,penalties: {
          home: 2,
          away: 3,
        }
      });
    expect(fixtureValue(cup.fixtures[0]).result).toMatchObject({
      homeScore: 1,
      awayScore: 1,
      penalties: { home: 2, away: 3 },
      winnerEntrantId: "two",
    });
    expect(cup.championEntrantId).toBe("two");
    expect(cup.standings.find((s) => s.entrantId === "two")).toMatchObject({
      wins: 1,
      draws: 0,
    });
  });

  it("refuses a level knockout game without a Penalty Shoot-out", () => {
    expect(() =>
      recordTournamentResult({ tournament: cupOf(["one","two"]),fixtureId: "round-1-match-1",homeScore: 2,awayScore: 2 })
    ).toThrow(/Penalties/);
  });

  it.each([
    { label: "a tied shoot-out", homeScore: 0, awayScore: 0, penalties: { home: 2, away: 2 }, message: /five roll-offs/ },
    { label: "a shoot-out with fewer than five roll-offs", homeScore: 0, awayScore: 0, penalties: { home: 3, away: 1 }, message: /five roll-offs/ },
    { label: "Penalties after a game someone won", homeScore: 2, awayScore: 1, penalties: { home: 3, away: 2 }, message: /level/ },
  ])("refuses $label", ({ homeScore, awayScore, penalties, message }) => {
    expect(() =>
      recordTournamentResult({
        tournament: cupOf(["one", "two"]),
        fixtureId: "round-1-match-1",
        homeScore,
        awayScore,
        penalties,
      })
    ).toThrow(message);
  });

  it("automatically advances a seeded bye", () => {
    const fixtures = generateSingleElimination([
      entrant("one", 1),
      entrant("two", 2),
      entrant("three", 3),
    ]);
    expect(
      fixtures.find((fixture) => fixture.result?.bye)?.result?.winnerEntrantId
    ).toBe("one");
  });
});

const pairOf = (fixture: CompetitionFixture) =>
  [fixture.homeEntrantId, fixture.awayEntrantId]
    .map(String)
    .sort((x, y) => x.localeCompare(y))
    .join(":");

const entrantsOf = (count: number) =>
  Array.from({ length: count }, (_, index) => entrant(`e${String(index)}`, index + 1));

const everyPair = (entrants: CompetitionEntrant[]) =>
  entrants
    .flatMap((home, index) => entrants.slice(index + 1).map((away) => [home.id, away.id].sort((x, y) => x.localeCompare(y)).join(":")))
    .sort((x, y) => x.localeCompare(y));

const seatsInRound = (fixtures: CompetitionFixture[], round: number) =>
  fixtures.flatMap((fixture) =>
    fixture.round === round ? [fixture.homeEntrantId, fixture.awayEntrantId] : []
  );

const scored = (fixture: CompetitionFixture, [home, away]: [number, number]): CompetitionFixture => ({
  ...fixture,
  status: "complete",
  result: {
    homeScore: home,
    awayScore: away,
    completedAt: 1,
    ...(home > away && { winnerEntrantId: String(fixture.homeEntrantId) }),
    ...(away > home && { winnerEntrantId: String(fixture.awayEntrantId) }),
  },
});

const total = (table: Standing[], key: "played" | "wins" | "draws" | "losses" | "points") =>
  table.reduce((sum, row) => sum + row[key], 0);

interface Score {
  readonly home: number;
  readonly away: number;
  readonly shootOut: number;
}

function playOn(cup: TournamentDoc, { home, away, shootOut }: Score): TournamentDoc {
  const next = cup.fixtures.find(({ status }) => status === "ready");
  if (!next) return cup;
  return recordTournamentResult({
    tournament: cup,
    fixtureId: next.id,
    homeScore: home,
    awayScore: away,
    ...(home === away && { penalties: { home: shootOut, away: 5 - shootOut } }),
  });
}

it("plays a cup of any size down to one champion, and everybody else loses exactly once", async () => {
  const goals = fc.nat({ max: 4 });
  const result = fc.record({ home: goals, away: goals, shootOut: fc.nat({ max: 5 }) });
  await fc.assert(
    fc.property(fc.integer({ min: 2, max: 16 }), fc.array(result, { minLength: 15, maxLength: 15 }), (count, scores) => {
      const ids = Array.from({ length: count }, (_, index) => `club-${String(index)}`);
      let cup = cupOf(ids);
      const played = scores.slice(0, count - 1);
      for (const score of played) cup = playOn(cup, score);
      expect(cup.status).toBe("complete");
      expect(cup.standings.filter(({ losses }) => losses === 0).map(({ entrantId }) => entrantId)).toEqual([cup.championEntrantId]);
      expect(cup.standings.filter(({ losses }) => losses === 1)).toHaveLength(count - 1);
    })
  );
});

describe("round robin and standings", () => {
  it("schedules every pairing exactly once, and nobody twice in a round, for any number of entrants", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 2, max: 12 }), (count) => {
        const entrants = entrantsOf(count);
        const fixtures = generateRoundRobin(entrants);
        expect(fixtures.map((fixture) => pairOf(fixture)).sort((x, y) => x.localeCompare(y))).toEqual(everyPair(entrants));
        const rounds = new Set(fixtures.map((fixture) => fixture.round));
        for (const round of rounds) {
          const seats = seatsInRound(fixtures, round);
          expect(new Set(seats).size).toBe(seats.length);
        }
      })
    );
  });

  it("keeps the table consistent with the results, whatever they are", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 8 }).chain((count) =>
          fc.tuple(
            fc.constant(count),
            fc.array(fc.tuple(fc.integer({ min: 0, max: 4 }), fc.integer({ min: 0, max: 4 })), {
              minLength: (count * (count - 1)) / 2,
              maxLength: (count * (count - 1)) / 2,
            })
          )
        ),
        ([count, scores]) => {
          const entrants = entrantsOf(count);
          const fixtures = generateRoundRobin(entrants).map((fixture, index) => scored(fixture, fixtureValue(scores[index])));
          const table = computeStandings(entrants, fixtures);
          const decided = scores.filter(([home, away]) => home !== away).length;
          const level = scores.length - decided;

          expect(total(table, "played")).toBe(2 * scores.length);
          expect([total(table, "wins"), total(table, "losses"), total(table, "draws")]).toEqual([decided, decided, 2 * level]);
          expect(total(table, "points")).toBe(3 * decided + 2 * level);
        }
      )
    );
  });
});
