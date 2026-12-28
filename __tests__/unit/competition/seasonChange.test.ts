import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  beginRedraft,
  canStartOffSeason,
  confirmLeagueRedraft,
  deadlinePassed,
  extendRedraftDeadline,
  startNextSeason,
  startOffSeason,
} from "../../../src/competition/leagueSeasons";
import { getCompetition, saveCompetition } from "../../../src/competition/repository";
import { createRosterRuleProfile } from "../../../src/competition/rosterRules";
import type { CompetitionFixture, LeagueDoc, TournamentDoc } from "../../../src/competition/types";
import { getTeamById, saveTeam } from "../../../src/game/managers/TeamManager";
import type { RedraftChoice } from "../../../src/game/rules/redraft";
import type { GameType } from "../../../src/game/variants/gameTypes";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import type { SeasonRecord, Team } from "../../../src/types/Team";
import { finishedOnlineLeague, seeded } from "../../utils/finishedLeague";
import { cup } from "../../utils/smallCompetitions";

const DAY = 24 * 60 * 60 * 1000;

async function changeTeam(id: string, change: Partial<Team>): Promise<void> {
  await saveTeam({ ...fixtureValue(getTeamById(id)), ...change });
}

function readyForNextSeason(league: LeagueDoc, change: Partial<LeagueDoc> = {}): LeagueDoc {
  return { ...league, offSeason: { redrafted: league.entrants.map(({ id }) => id) }, ...change };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

function decided(id: string, winner: string, loser: string): CompetitionFixture {
  return {
    id,
    round: 2,
    order: 1,
    homeEntrantId: winner,
    awayEntrantId: loser,
    status: "complete",
    result: { homeScore: 1, awayScore: 0, winnerEntrantId: winner, completedAt: 1 },
  };
}

describe("the next season keeps the league's rules", () => {
  it("copies the ruleset, the computer's difficulty and each round's game type, and raises the budget cap", async () => {
    const { league } = await finishedOnlineLeague();
    const played = new Map<number, { gameType: GameType }>([
      [1, { gameType: "beach-bowl" }],
      [3, { gameType: "sevens" }],
    ]);
    const next = await startNextSeason(
      readyForNextSeason(league, {
        id: "twelfth",
        name: "Online Cup, season 12",
        season: 12,
        ruleset: "naf-sevens-2026-09-26",
        gameType: "street-bowl",
        computerDifficulty: "hard",
        rosterProfile: createRosterRuleProfile({ advancementMode: "advanced-league", draftBudget: 500_000 }),
        fixtures: league.fixtures.map((fixture) => ({ ...fixture, ...played.get(fixture.round) })),
      })
    );
    expect(next).toMatchObject({
      name: "Online Cup, season 13",
      season: 13,
      ruleset: "naf-sevens-2026-09-26",
      gameType: "street-bowl",
      computerDifficulty: "hard",
      redraftBase: 500_000,
      rosterProfile: { advancementMode: "advanced-league", draftBudget: 650_000 },
    });
    expect([1, 2, 3].map((round) => next.fixtures.find((fixture) => fixture.round === round)?.gameType)).toEqual([
      "beach-bowl",
      "street-bowl",
      "sevens",
    ]);
  });

  it("draws from the same pool of game types again", async () => {
    const { league } = await finishedOnlineLeague();
    const next = await startNextSeason(
      readyForNextSeason(league, {
        gameTypePool: ["street-bowl", "beach-bowl"],
        fixtures: league.fixtures.map((fixture) => ({ ...fixture, gameType: "beach-bowl" })),
      })
    );
    expect(next.gameTypePool).toEqual(["street-bowl", "beach-bowl"]);
    expect(next.fixtures.map(({ gameType }) => gameType)).toEqual(next.fixtures.map(() => undefined));
  });

  it("adds nothing a plain league never had", async () => {
    const { league } = await finishedOnlineLeague();
    const next = await startNextSeason(readyForNextSeason(league));
    expect(next).not.toHaveProperty("gameType");
    expect(next).not.toHaveProperty("gameTypePool");
    expect(next).not.toHaveProperty("rosterProfile");
    expect(next.fixtures.filter((fixture) => "gameType" in fixture)).toEqual([]);
  });

  it("welcomes back a team that withdrew", async () => {
    const { league } = await finishedOnlineLeague();
    const [first, ...others] = league.entrants;
    const next = await startNextSeason(
      readyForNextSeason(league, { entrants: [{ ...fixtureValue(first), withdrawn: true }, ...others] })
    );
    expect(next.entrants).toHaveLength(4);
    expect(next.entrants.filter((entrant) => "withdrawn" in entrant)).toEqual([]);
  });
});

describe("the play-off trophy", () => {
  it.each([
    { finish: "champion", before: {}, after: { gold: 100_000, rerolls: 3, trophy: true } },
    { finish: "champion", before: { trophy: true }, after: { gold: 100_000, rerolls: 2, trophy: true } },
    { finish: "runner-up", before: { trophy: true }, after: { gold: 60_000, rerolls: 1, trophy: undefined } },
    { finish: "third", before: {}, after: { gold: 30_000, rerolls: 2, trophy: undefined } },
  ] as const)("pays the $finish, who had $before", async ({ finish, before, after }) => {
    const { league, own, amy, bob, bot } = await finishedOnlineLeague();
    const entrantOf = (team: Team) => fixtureValue(league.entrants.find(({ teamId }) => teamId === team.id)).id;
    const order = {
      champion: [own, amy, bob, bot],
      "runner-up": [amy, own, bob, bot],
      third: [amy, bob, own, bot],
    }[finish].map((team) => entrantOf(team));
    const [first = "", second = "", third = "", fourth = ""] = order;
    const playOffs: TournamentDoc = {
      ...cup(["a", "b"]),
      id: "play-offs",
      playOffs: true,
      status: "complete",
      entrants: league.entrants,
      fixtures: [decided("final", first, second), { ...decided("third", third, fourth), thirdPlace: true }],
    };
    await saveCompetition(playOffs);
    await changeTeam(own.id, { treasury: 10_000, rerolls: 2, ...before });
    const season = new Map([[entrantOf(own), { played: 3, wins: 2, draws: 1 }]]);
    const standings = league.standings.map((standing) => ({ ...standing, ...season.get(standing.entrantId) }));

    await startOffSeason({ ...league, standings, playOffsId: "play-offs" }, { random: seeded, deadlineDays: 7 });

    const team = fixtureValue(getTeamById(own.id));
    expect({ gold: team.treasury - 10_000, rerolls: team.rerolls, trophy: team.trophy }).toEqual(after);
    expect(team.pendingRedraft).toMatchObject({ played: 3, wins: 2, draws: 1 });
  });
});

describe("a season change that cannot happen", () => {
  const REFUSED = "Error: This league cannot start an off-season.";

  it.each<{ when: string; change: Partial<LeagueDoc>; can: boolean; answer: string }>([
    { when: "the league is over", change: {}, can: true, answer: "started" },
    { when: "games are left", change: { status: "active" }, can: false, answer: REFUSED },
    { when: "the off-season has begun", change: { offSeason: { redrafted: [] } }, can: false, answer: REFUSED },
    { when: "the next season exists", change: { nextSeasonId: "next" }, can: false, answer: REFUSED },
  ])("an off-season can start: $can when $when", async ({ change, can, answer }) => {
    const { league } = await finishedOnlineLeague();
    const now = { ...league, ...change };
    expect(canStartOffSeason(now)).toBe(can);
    const started = startOffSeason(now, { random: seeded, deadlineDays: 7 }).then(() => "started", String);
    expect(await started).toBe(answer);
  });

  it("leaves an earlier season of a club's home league to Club mode", async () => {
    const { league, own } = await finishedOnlineLeague();
    const history: SeasonRecord[] = [
      { season: 1, gameType: "sevens", leagueId: league.id, position: 1, wins: 1, draws: 0, losses: 0, champion: "Oaks" },
    ];
    await changeTeam(own.id, {
      club: { league: { season: 2, rivalIds: [], benchIds: [], leagueId: "season-2", history } },
    });
    expect(canStartOffSeason(league)).toBe(false);
    expect(canStartOffSeason({ ...league, id: "another-league" })).toBe(true);
  });

  const KEEP_ALL: RedraftChoice = { keep: [], rerolls: 6, apothecary: true, coaches: 3, cheerleaders: 3 };

  it.each<{ error: string; act: (league: LeagueDoc, own: Team) => Promise<unknown> }>([
    { error: "That team is not in your library.", act: (league) => beginRedraft(league, "nobody", seeded) },
    { error: "This league is not in its off-season.", act: (league, own) => beginRedraft(league, own.id, seeded) },
    {
      error: "This league is not in its off-season.",
      act: (league, own) =>
        beginRedraft({ ...readyForNextSeason(league), nextSeasonId: "next" }, own.id, seeded),
    },
    {
      error: "Organizer Oaks must finish another competition or redraft first.",
      act: async (league, own) => {
        await changeTeam(own.id, { pendingRedraft: { leagueId: "x", season: 1, draftBudget: 1, played: 0, wins: 0, draws: 0 } });
        return beginRedraft(readyForNextSeason(league), own.id, seeded);
      },
    },
    { error: "No redraft is waiting.", act: (_league, own) => confirmLeagueRedraft(own.id, KEEP_ALL) },
    { error: "This league has no off-season to finish.", act: (league) => startNextSeason(league) },
    {
      error: "This league has no off-season to finish.",
      act: (league) => startNextSeason({ ...readyForNextSeason(league), nextSeasonId: "next" }),
    },
    {
      error: "A league needs at least two teams.",
      act: (league) =>
        startNextSeason({
          ...league,
          offSeason: {
            redrafted: league.entrants.map(({ id }) => id),
            dropped: league.entrants.slice(1).map(({ id }) => id),
          },
        }),
    },
  ])("refuses: $error", async ({ error, act }) => {
    const { league, own } = await finishedOnlineLeague();
    await expect(act(league, own)).rejects.toThrow(error);
  });

  it.each<{ error: string; team?: Partial<Team>; saved?: (before: LeagueDoc, started: LeagueDoc) => LeagueDoc }>([
    {
      error: "Finish Organizer Oaks's post-game steps on its team sheet first.",
      team: {
        pendingDevelopment: [
          { id: "skill", kind: "sevens-skill-selection", matchId: "m", eligibleParticipantIds: [], createdAt: 1 },
        ],
      },
    },
    { error: "That league is not in its off-season.", saved: (before) => before },
    { error: "Organizer Oaks is not in Online Cup.", saved: (_before, started) => ({ ...started, entrants: [] }) },
    { error: "The redraft costs" },
  ])("keeps the team as it was when a redraft is refused: $error", async ({ error, team = {}, saved = (_before, started) => started }) => {
    const { league, own } = await finishedOnlineLeague();
    const started = await startOffSeason(league, { random: seeded, deadlineDays: 7 });
    await saveCompetition(saved(league, started));
    await changeTeam(own.id, { ...team, treasury: 0 });
    const before = fixtureValue(getTeamById(own.id));
    const everyone = { ...KEEP_ALL, keep: before.players.map(({ id }) => id) };
    await expect(confirmLeagueRedraft(own.id, everyone)).rejects.toThrow(error);
    expect(getTeamById(own.id)).toEqual(before);
  });
});

describe("the redraft deadline", () => {
  const NOW = 1_800_000_000_000;

  it.each([
    { offSeason: { redrafted: [], deadline: NOW + 1 }, passed: false },
    { offSeason: { redrafted: [], deadline: NOW }, passed: false },
    { offSeason: { redrafted: [], deadline: NOW - 1 }, passed: true },
    { offSeason: { redrafted: [] }, passed: false },
  ])("has passed: $passed with $offSeason", async ({ offSeason, passed }) => {
    const { league } = await finishedOnlineLeague();
    expect(deadlinePassed({ ...league, offSeason }, NOW)).toBe(passed);
  });

  it.each([
    { from: "the deadline while it still runs", deadline: NOW + DAY, extended: NOW + 3 * DAY },
    { from: "now once it has passed", deadline: NOW - DAY, extended: NOW + 2 * DAY },
  ])("counts two more days from $from", async ({ deadline, extended }) => {
    const { league } = await finishedOnlineLeague();
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    await saveCompetition({ ...league, offSeason: { redrafted: ["amy"], deadline } });
    await extendRedraftDeadline(league, 2);
    expect(await getCompetition("league", league.id)).toMatchObject({
      offSeason: { redrafted: ["amy"], deadline: extended },
    });
  });
});
