import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/firebase/config", () => ({
  isFirebaseConfigured: vi.fn(() => false),
  getDb: vi.fn(),
}));

import { startLeaguePlayOffs } from "../../../src/competition/leaguePlayOffs";
import { startOffSeason } from "../../../src/competition/leagueSeasons";
import { PLAY_OFF_PRIZES, playOffPlaces } from "../../../src/competition/seasonEnd";
import { getTeamById } from "../../../src/game/managers/TeamManager";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { finishedLeague, playOutCompetition, seeded } from "../../utils/finishedLeague";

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
});
