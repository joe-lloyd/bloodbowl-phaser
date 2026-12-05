import { describe, expect, it } from "vitest";
import { computeStandings, generateRoundRobin } from "../../src/competition/logic";
import {
  currentRound,
  leaders,
  nextMatch,
  teamNextMatch,
} from "../../src/competition/summary";
import type {
  CompetitionEntrant,
  CompetitionFixture,
  LeagueDoc,
} from "../../src/competition/types";

function entrant(name: string, extra: Partial<CompetitionEntrant> = {}): CompetitionEntrant {
  return {
    id: `local:${name}`,
    teamId: name,
    ownerUid: null,
    name,
    rosterName: "Human",
    seed: 1,
    ...extra,
  };
}

function league(entrants: CompetitionEntrant[], fixtures: CompetitionFixture[]): LeagueDoc {
  return {
    id: "season",
    type: "league",
    name: "Season",
    organizerUid: null,
    participantUids: [],
    status: "active",
    entrants,
    fixtures,
    standings: computeStandings(entrants, fixtures),
    points: { win: 3, draw: 1, loss: 0 },
    createdAt: 1,
    updatedAt: 1,
  };
}

const homeWin = (fixture: CompetitionFixture) => {
  fixture.status = "complete";
  fixture.result = { homeScore: 2, awayScore: 0, completedAt: 1 };
};

describe("the competition poster summary", () => {
  it("lists the table leaders and the first unfinished round", () => {
    const entrants = ["Reavers", "Badgers", "Hammers", "Lads"].map((name) => entrant(name));
    const fixtures = generateRoundRobin(entrants);
    for (const fixture of fixtures) if (fixture.round === 1) homeWin(fixture);
    const doc = league(entrants, fixtures);

    expect(currentRound(doc)).toBe(2);
    const top = leaders(doc, 3);
    expect(top).toHaveLength(3);
    expect(top.map((row) => row.standing.points)).toEqual([3, 3, 0]);
  });

  it("finds the next ready fixture a person coaches, skipping computer games", () => {
    const entrants = [
      entrant("Bots", { computerCoached: true }),
      entrant("Rivals", { computerCoached: true }),
      entrant("Mine"),
      entrant("Theirs", { ownerUid: "someone-else" }),
    ];
    const fixtures: CompetitionFixture[] = [
      { id: "a", round: 1, order: 0, homeEntrantId: "local:Bots", awayEntrantId: "local:Rivals", status: "ready" },
      { id: "b", round: 1, order: 1, homeEntrantId: "local:Theirs", awayEntrantId: "local:Mine", status: "ready" },
    ];

    const found = nextMatch([league(entrants, fixtures)], "me");

    expect(found?.fixture.id).toBe("b");
    expect(found?.away?.name).toBe("Mine");
  });

  it("skips an online fixture whose round has not opened yet", () => {
    const entrants = [entrant("Mine"), entrant("Rivals"), entrant("Others"), entrant("Last")];
    const fixtures: CompetitionFixture[] = [
      { id: "r1-mine", round: 1, order: 0, homeEntrantId: "local:Mine", awayEntrantId: "local:Rivals", status: "complete", result: { homeScore: 1, awayScore: 0, completedAt: 2 } },
      { id: "r1-others", round: 1, order: 1, homeEntrantId: "local:Others", awayEntrantId: "local:Last", status: "ready" },
      { id: "r2-mine", round: 2, order: 0, homeEntrantId: "local:Mine", awayEntrantId: "local:Others", status: "ready" },
    ];
    const online = {
      ...league(entrants, fixtures),
      online: { places: 4, listed: true, roundDays: 3, computerGames: "simulate" as const, startedAt: 1 },
    };

    expect(nextMatch([online], null)?.fixture.id).toBe("r1-others");
  });

  it("finds nothing once every fixture is played", () => {
    const entrants = [entrant("Reavers"), entrant("Badgers")];
    const fixtures = generateRoundRobin(entrants);
    for (const fixture of fixtures) homeWin(fixture);
    const doc = { ...league(entrants, fixtures), status: "complete" as const };

    expect(currentRound(doc)).toBeNull();
    expect(nextMatch([doc], null)).toBeNull();
  });

  it("finds the ready fixture of one team, not the coach's other teams", () => {
    const entrants = [entrant("Mine"), entrant("Spare"), entrant("Rivals"), entrant("Others")];
    const fixtures: CompetitionFixture[] = [
      { id: "spare", round: 1, order: 0, homeEntrantId: "local:Spare", awayEntrantId: "local:Rivals", status: "ready" },
      { id: "mine", round: 1, order: 1, homeEntrantId: "local:Others", awayEntrantId: "local:Mine", status: "ready" },
    ];
    const doc = league(entrants, fixtures);

    expect(teamNextMatch(doc, "Mine")?.fixture.id).toBe("mine");
    expect(teamNextMatch(doc, "Spare")?.fixture.id).toBe("spare");
  });

  it("finds no match for a team that withdrew or has only a scheduled fixture", () => {
    const entrants = [entrant("Gone", { withdrawn: true }), entrant("Waiting"), entrant("Rivals")];
    const fixtures: CompetitionFixture[] = [
      { id: "gone", round: 1, order: 0, homeEntrantId: "local:Gone", awayEntrantId: "local:Rivals", status: "ready" },
      { id: "later", round: 2, order: 0, homeEntrantId: "local:Waiting", awayEntrantId: null, status: "scheduled" },
    ];
    const doc = league(entrants, fixtures);

    expect(teamNextMatch(doc, "Gone")).toBeNull();
    expect(teamNextMatch(doc, "Waiting")).toBeNull();
  });
});
