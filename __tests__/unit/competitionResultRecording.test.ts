import { fixtureValue } from "../../src/testing/fixtureValue";
import { beforeEach, describe, expect, it } from "vitest";
import {
  generateRoundRobin,
  generateSingleElimination,
  computeStandings,
} from "../../src/competition/logic";
import { getCompetition, saveCompetition } from "../../src/competition/repository";
import {
  keepRecordedResult,
  recordCompetitionFixture,
  withdrawFromCompetition,
} from "../../src/competition/resultRecording";
import {
  type LeagueDoc,
  type TournamentDoc,
} from "../../src/competition/types";
import {
  loadTeams,
  saveTeams,
  setTeamRepository,
} from "../../src/game/managers/TeamManager";
import { type Team, type TeamAdvancementMode } from "../../src/types/Team";
import { InjuryType, type Player } from "../../src/types/Player";
import { TeamBuilder } from "../utils/test-builders";
import { localEntrants } from "../utils/leagueSeeds";
import { smallLeague } from "../utils/smallCompetitions";

function team(id: string): Team {
  return {
    id,
    name: id.toUpperCase(),
    rosterName: "Human",
    players: [],
    wins: 0,
    draws: 0,
    losses: 0,
    touchdowns: 0,
  } as unknown as Team;
}

beforeEach(() => {
  localStorage.clear();
  setTeamRepository(null);
});

describe("competition result orchestration", () => {
  it("updates standings, owned team records and first-match activation exactly once", async () => {
    const teams = [team("home"), team("away")];
    saveTeams(teams);
    expect(teams.every((candidate) => candidate.firstMatchPlayedAt == null)).toBe(true);
    const entrants = localEntrants(teams);
    const fixtures = generateRoundRobin(entrants);
    const league: LeagueDoc = {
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
    await saveCompetition(league);
    const context = {
      competitionType: "league" as const,
      competitionId: league.id,
      fixtureId: fixtureValue(fixtures[0]).id,
    };

    const updated = await recordCompetitionFixture({ context,homeScore: 2,awayScore: 1 });
    await recordCompetitionFixture({ context,homeScore: 2,awayScore: 1 });

    expect(updated.standings[0]).toMatchObject({ wins: 1, points: 3 });
    const saved = loadTeams();
    expect(saved.find((candidate) => candidate.id === "home")).toMatchObject({
      wins: 1,
      touchdowns: 2,
    });
    expect(saved.find((candidate) => candidate.id === "away")).toMatchObject({
      losses: 1,
      touchdowns: 1,
    });
    expect(saved.find((candidate) => candidate.id === "home")?.firstMatchPlayedAt).toEqual(expect.any(Number));
    expect(saved.find((candidate) => candidate.id === "away")?.firstMatchPlayedAt).toEqual(expect.any(Number));
  });

  it("keeps the Dedicated Fans each team ended the game on", async () => {
    const teams = [team("home3"), team("away3")];
    saveTeams(teams);
    const entrants = localEntrants(teams);
    const fixtures = generateRoundRobin(entrants);
    const league: LeagueDoc = {
      id: "season3",
      type: "league",
      name: "Season3",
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
    await saveCompetition(league);

    await recordCompetitionFixture(
    {
      context: {
        competitionType: "league",
        competitionId: league.id,
        fixtureId: fixtureValue(fixtures[0]).id,
      },homeScore: 1,awayScore: 0,progressedTeams: {
        home: { ...fixtureValue(teams[0]),dedicatedFans: 3 },
        away: { ...fixtureValue(teams[1]),dedicatedFans: 1 },
      }
    }    );

    const saved = loadTeams();
    expect(saved.find((t) => t.id === "home3")?.dedicatedFans).toBe(3);
    expect(saved.find((t) => t.id === "away3")?.dedicatedFans).toBe(1);
  });

  it("counts a cup game won on Penalties as a win and a loss", async () => {
    const teams = [team("home4"), team("away4")];
    saveTeams(teams);
    const entrants = localEntrants(teams);
    const fixtures = generateSingleElimination(entrants);
    const cup: TournamentDoc = {
      id: "cup4",
      type: "tournament",
      format: "single-elimination",
      name: "Cup4",
      organizerUid: null,
      participantUids: [],
      status: "active",
      entrants,
      fixtures,
      standings: computeStandings(entrants, fixtures),
      createdAt: 1,
      updatedAt: 1,
    };
    await saveCompetition(cup);

    const updated = await recordCompetitionFixture(
    {
      context: {
        competitionType: "tournament",
        competitionId: cup.id,
        fixtureId: fixtureValue(fixtures[0]).id,
      },homeScore: 1,awayScore: 1,penalties: { home: 3,away: 2 }
    }    );

    expect(updated).toMatchObject({
      type: "tournament",
      championEntrantId: "local:home4",
    });
    const saved = loadTeams();
    expect(saved.find((t) => t.id === "home4")).toMatchObject({
      wins: 1,
      draws: 0,
      touchdowns: 1,
    });
    expect(saved.find((t) => t.id === "away4")).toMatchObject({
      losses: 1,
      draws: 0,
      touchdowns: 1,
    });
  });

  it.each([
    ["matched-play", []],
    ["advanced-league", [InjuryType.MISS_NEXT_GAME]],
  ] as const)(
    "a %s team keeps the injuries from a fixture only if they carry",
    async (mode: TeamAdvancementMode, kept) => {
      let stored: Team[] = [];
      setTeamRepository({
        loadTeams: () => structuredClone(stored),
        saveTeams: (next) => {
          stored = structuredClone(next);
        },
        deleteTeam: () => undefined,
      });
      const teams = ["home5", "away5"].map((id) => {
        const built = new TeamBuilder().withId(id).withPlayers(1).build();
        built.advancementMode = mode;
        return built;
      });
      await saveTeams(teams);
      const entrants = localEntrants(teams);
      const fixtures = generateRoundRobin(entrants);
      await saveCompetition({
        id: `season-${mode}`,
        type: "league",
        name: "Season5",
        organizerUid: null,
        participantUids: [],
        status: "active",
        entrants,
        fixtures,
        standings: computeStandings(entrants, fixtures),
        points: { win: 3, draw: 1, loss: 0 },
        createdAt: 1,
        updatedAt: 1,
      });
      const injured = structuredClone(fixtureValue(teams[0]));
      fixtureValue(injured.players[0]).injuries.push(InjuryType.MISS_NEXT_GAME);

      await recordCompetitionFixture({
        context: {
          competitionType: "league",
          competitionId: `season-${mode}`,
          fixtureId: fixtureValue(fixtures[0]).id,
        },
        homeScore: 1,
        awayScore: 0,
        progressedTeams: { home: injured, away: fixtureValue(teams[1]) },
      });

      const home = stored.find((t) => t.id === "home5");
      expect(fixtureValue(home?.players[0]).injuries).toEqual(kept);
    }
  );
});

const offer = (id: string) =>
  ({ id, kind: "drafted-player-offer", playerId: id, roll: 1, addedSkillCount: 1, matchId: "m", createdAt: 1 }) as const;
const mistakes = (id: string) => ({ id, kind: "expensive-mistakes", fixtureKey: id, createdAt: 1 }) as const;
const journeyman = { id: "journeyman", kind: "journeyman-offer", playerId: "j", matchId: "m", createdAt: 1 } as const;

function drafted(player: Player) {
  return { id: `draft-${player.id}`, playerId: player.id, playerName: player.playerName, roll: 1, addedSkillCount: 1, removedAt: 1, player };
}

describe("the results screen saves a team after the competition did", () => {
  it("keeps what the competition wrote and the match's own post-game steps", async () => {
    const built = new TeamBuilder().withId("keeper").withPlayers(4).build();
    const [first, second, third] = built.players.map((player) => fixtureValue(player));
    const stored: Team = {
      ...structuredClone(built),
      players: built.players.slice(2),
      wins: 4, draws: 3, losses: 2, touchdowns: 9, treasury: 170_000,
      recordedFixtureIds: ["league:f1"],
      pendingDevelopment: [mistakes("shared"), mistakes("new"), offer("scouted"), journeyman],
      draftHistory: [drafted(fixtureValue(first)), drafted(fixtureValue(second))],
    };
    await saveTeams([stored]);
    const match: Team = {
      ...structuredClone(built),
      players: built.players.slice(1),
      activeCompetitionId: "league",
      pendingDevelopment: [mistakes("shared")],
      draftHistory: [drafted(fixtureValue(first))],
    };

    keepRecordedResult(match);

    expect(match).toMatchObject({ wins: 4, draws: 3, losses: 2, touchdowns: 9, treasury: 170_000 });
    expect(match.recordedFixtureIds).toEqual(["league:f1"]);
    expect(match.pendingDevelopment?.map(({ id }) => id)).toEqual(["shared", "new", "scouted"]);
    expect(match.draftHistory?.map(({ playerId }) => playerId)).toEqual([first?.id, second?.id]);
    expect(match.players.map(({ id }) => id)).toEqual(built.players.slice(2).map(({ id }) => id));
    expect(match.players.map(({ id }) => id)).toContain(third?.id);
    expect(match).not.toHaveProperty("activeCompetitionId");
  });

  it("adds nothing when the competition wrote nothing new", async () => {
    const stored = new TeamBuilder().withId("plain").withPlayers(1).build();
    await saveTeams([{ ...stored, activeCompetitionId: "league" }]);
    const match: Team = { ...structuredClone(stored), recordedFixtureIds: ["old"] };
    keepRecordedResult(match);
    expect(match.activeCompetitionId).toBe("league");
    expect(match).not.toHaveProperty("recordedFixtureIds");
    expect(match).not.toHaveProperty("pendingDevelopment");
    expect(match).not.toHaveProperty("draftHistory");
  });

  it("leaves a team alone that is not in the library", () => {
    const match = new TeamBuilder().withId("visitor").withPlayers(1).build();
    const before = structuredClone(match);
    keepRecordedResult(match);
    expect(match).toEqual(before);
  });
});

describe("a result nobody can record", () => {
  it.each([
    { what: "a result for an unknown game", act: (id: string) => recordCompetitionFixture({ context: { competitionType: "league", competitionId: id, fixtureId: "gone" }, homeScore: 1, awayScore: 0 }), error: "Fixture not found." },
    { what: "a withdrawal of an unknown team", act: (id: string) => withdrawFromCompetition({ competitionType: "league", competitionId: id }, "gone"), error: "Entrant not found." },
  ])("refuses $what and changes nothing", async ({ act, error }) => {
    const league = smallLeague(["a", "b"], { win: 3, draw: 1, loss: 0 });
    await saveCompetition(league);
    await expect(act(league.id)).rejects.toThrow(error);
    expect(await getCompetition("league", league.id)).toEqual(league);
  });
});

it("writes down how a game was played", async () => {
  const league = smallLeague(["a", "b", "c", "d"], { win: 3, draw: 1, loss: 0 });
  await saveCompetition(league);
  const { id } = fixtureValue(league.fixtures[1]);
  const updated = await recordCompetitionFixture({
    context: { competitionType: "league", competitionId: league.id, fixtureId: id, playedVia: "reported" },
    homeScore: 1,
    awayScore: 0,
  });
  expect(updated.fixtures.filter(({ result }) => result).map(({ id: played, result }) => [played, result?.playedVia])).toEqual([
    [id, "reported"],
  ]);
});
