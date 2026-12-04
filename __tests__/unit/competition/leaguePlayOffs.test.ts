import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/firebase/config", () => ({
  isFirebaseConfigured: vi.fn(() => false),
  getDb: vi.fn(),
}));

import { canStartPlayOffs, startLeaguePlayOffs } from "../../../src/competition/leaguePlayOffs";
import { deleteCompetition } from "../../../src/competition/deleteCompetition";
import { startOffSeason } from "../../../src/competition/leagueSeasons";
import { PLAY_OFF_PRIZES, playOffPlaces } from "../../../src/competition/seasonEnd";
import { getTeamById, saveTeam } from "../../../src/game/managers/TeamManager";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { finishedLeague, finishedOnlineLeague, playOutCompetition, seeded } from "../../utils/finishedLeague";

describe("a league's play-offs", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("seeds the top four by the table, with a third-place game", async () => {
    const { league } = await finishedLeague();

    const { playOffs } = await startLeaguePlayOffs(league);

    expect(playOffs.type === "tournament" && playOffs.playOffs).toBe(true);
    expect(playOffs.name).toBe("Reikland League play-offs");
    expect(playOffs.entrants.map((entrant) => entrant.teamId)).toEqual(
      league.standings.map(
        (standing) => fixtureValue(league.entrants.find((entrant) => entrant.id === standing.entrantId)).teamId
      )
    );
    expect(playOffs.fixtures.filter((fixture) => fixture.thirdPlace)).toHaveLength(1);
  });

  it("holds the off-season until the play-offs finish, then pays prizes and the trophy", async () => {
    const { league, anvils, tusks } = await finishedLeague();
    const started = await startLeaguePlayOffs(league);
    await expect(startOffSeason(started.league, { random: seeded })).rejects.toThrow(
      "Finish the play-offs before the off-season."
    );
    const finished = await playOutCompetition("tournament", started.playOffs.id);
    if (finished.type !== "tournament") throw new Error("not a tournament");
    const places = playOffPlaces(finished);
    const before = new Map(
      [anvils, tusks].map((team) => {
        const stored = fixtureValue(getTeamById(team.id));
        return [team.id, { treasury: stored.treasury, rerolls: stored.rerolls }];
      })
    );

    await startOffSeason(started.league, { random: seeded });

    for (const team of [anvils, tusks]) {
      const after = fixtureValue(getTeamById(team.id));
      const was = fixtureValue(before.get(team.id));
      const finish = fixtureValue(places.get(team.id));
      expect(after.treasury).toBe(was.treasury + PLAY_OFF_PRIZES[finish]);
      expect(after.trophy).toBe(finish === "champion" ? true : undefined);
      expect(after.rerolls).toBe(was.rerolls + (finish === "champion" ? 1 : 0));
    }
  });

  it("refuses to pay prizes while a team's post-game steps still wait", async () => {
    const { league, anvils } = await finishedLeague();
    const started = await startLeaguePlayOffs(league);
    await playOutCompetition("tournament", started.playOffs.id);
    const waiting = fixtureValue(getTeamById(anvils.id));
    waiting.treasury = 200_000;
    waiting.pendingDevelopment = [
      { id: "em-1", kind: "expensive-mistakes", fixtureKey: "final", createdAt: 1 },
    ];
    await saveTeam(waiting);

    await expect(startOffSeason(started.league, { random: seeded })).rejects.toThrow(
      "Finish Altdorf Anvils's post-game steps on the team sheet before the prizes are paid."
    );
  });

  it("goes on without prizes when the play-off bracket was deleted", async () => {
    const { league, anvils } = await finishedLeague();
    const started = await startLeaguePlayOffs(league);
    const finished = await playOutCompetition("tournament", started.playOffs.id);
    await deleteCompetition(finished, null);
    const before = fixtureValue(getTeamById(anvils.id)).treasury;

    const offSeason = await startOffSeason(started.league, { random: seeded });

    expect(offSeason.offSeason).toBeDefined();
    expect(getTeamById(anvils.id)?.treasury).toBe(before);
    expect(league.entrants.filter((entrant) => !getTeamById(entrant.teamId))).toEqual([]);
  });

  it("runs online, and a computer team's leftover play-off lock does not block the off-season", async () => {
    const { league, bot } = await finishedOnlineLeague();
    expect(canStartPlayOffs(league)).toBe(true);
    const started = await startLeaguePlayOffs(league);
    expect(started.playOffs.online?.places).toBe(4);
    expect(getTeamById(bot.id)?.activeCompetitionId).toBe(started.playOffs.id);
    await playOutCompetition("tournament", started.playOffs.id);
    const stuck = fixtureValue(getTeamById(bot.id));
    stuck.activeCompetitionId = started.playOffs.id;
    await saveTeam(stuck);

    await startOffSeason(started.league, { random: seeded, deadlineDays: 7 });

    expect(getTeamById(bot.id)?.activeCompetitionId).toBeUndefined();
  });
});
