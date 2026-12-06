import { beforeEach, describe, expect, it } from "vitest";

import {
  canStartOffSeason,
  confirmLeagueRedraft,
  pendingRedraftBudget,
  startNextSeason,
  startOffSeason,
  waitingForRedraft,
} from "../../../src/competition/leagueSeasons";
import { getCompetition } from "../../../src/competition/repository";
import { deleteTeam, getTeamById, saveTeam } from "../../../src/game/managers/TeamManager";
import { createCompetition } from "../../../src/competition/create";
import { finishedLeague, seeded } from "../../utils/finishedLeague";
import { computerRedraftChoice } from "../../../src/game/rules/redraft";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import type { CompetitionDoc, LeagueDoc } from "../../../src/competition/types";

function leagueOf(competition: CompetitionDoc): LeagueDoc {
  if (competition.type !== "league") throw new Error("not a league");
  return competition;
}

async function readyForNextSeason(leagueId: string) {
  const ready = leagueOf(fixtureValue(await getCompetition("league", leagueId)));
  expect(waitingForRedraft(ready)).toEqual([]);
  return ready;
}

describe("a local league's next season", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("redrafts computer teams at once and leaves each coach's team waiting", async () => {
    const { league, anvils, tusks } = await finishedLeague();
    expect(league.status).toBe("complete");

    const offSeason = await startOffSeason(league, { random: seeded });

    expect(waitingForRedraft(offSeason).map((entrant) => entrant.teamId)).toEqual(
      expect.arrayContaining([anvils.id, tusks.id])
    );
    expect(waitingForRedraft(offSeason)).toHaveLength(2);
    const anvilsAfter = fixtureValue(getTeamById(anvils.id));
    const standing = fixtureValue(
      league.standings.find(
        (each) => league.entrants.find((entrant) => entrant.id === each.entrantId)?.teamId === anvils.id
      )
    );
    expect(anvilsAfter.pendingRedraft).toEqual({
      leagueId: league.id,
      season: 1,
      draftBudget: 600_000,
      played: standing.played,
      wins: standing.wins,
      draws: standing.draws,
    });
    expect(anvilsAfter.players.every((player) => player.seasons === 1)).toBe(true);
  });

  it("prices the redraft from the draft budget, the treasury and the rulebook bonuses", async () => {
    const { league, anvils } = await finishedLeague();
    await startOffSeason(league, { random: seeded });
    const team = fixtureValue(getTeamById(anvils.id));
    const pending = fixtureValue(team.pendingRedraft);
    team.treasury = 50_000;

    const record = { ...pending, played: 3, wins: 1, draws: 1 };
    expect(pendingRedraftBudget(team, record)).toBe(600_000 + 50_000 + 60_000 + 20_000 + 10_000);
    team.treasury = 400_000;
    expect(pendingRedraftBudget(team, pending)).toBe(780_000);
  });

  it("refuses the next season until every coach has redrafted, then rolls the league over", async () => {
    const { league, anvils, tusks } = await finishedLeague();
    const offSeason = await startOffSeason(league, { random: seeded });
    await expect(startNextSeason(offSeason)).rejects.toThrow(/Still waiting for/);

    for (const team of [anvils, tusks]) {
      const current = fixtureValue(getTeamById(team.id));
      const budget = pendingRedraftBudget(current, fixtureValue(current.pendingRedraft));
      await confirmLeagueRedraft(team.id, computerRedraftChoice(current, budget));
      expect(getTeamById(team.id)?.pendingRedraft).toBeUndefined();
    }
    const ready = await readyForNextSeason(league.id);

    const next = await startNextSeason(ready);

    expect(next.name).toBe("Reikland League, season 2");
    expect(next.season).toBe(2);
    expect(next.previousSeasonId).toBe(league.id);
    expect(next.redraftBase).toBe(600_000);
    expect(next.status).toBe("active");
    expect(next.entrants.map((entrant) => entrant.teamId)).toEqual(
      league.entrants.map((entrant) => entrant.teamId)
    );
    const old = fixtureValue(await getCompetition("league", league.id));
    expect(leagueOf(old).nextSeasonId).toBe(next.id);
  });

  it("drops a team deleted during the off-season and starts the season without it", async () => {
    const { league, anvils, tusks } = await finishedLeague();
    await startOffSeason(league, { random: seeded });
    await deleteTeam(tusks.id);
    const current = fixtureValue(getTeamById(anvils.id));
    const budget = pendingRedraftBudget(current, fixtureValue(current.pendingRedraft));
    await confirmLeagueRedraft(anvils.id, computerRedraftChoice(current, budget));
    const ready = await readyForNextSeason(league.id);
    const next = await startNextSeason(ready);
    expect(next.entrants.map((entrant) => entrant.teamId)).not.toContain(tusks.id);
    expect(next.entrants).toHaveLength(3);
  });

  it("refuses an off-season while one of its teams plays in another league", async () => {
    const { league, anvils } = await finishedLeague();
    await createCompetition({
      type: "league",
      name: "Summer League",
      organizerUid: null,
      entrants: [
        { team: fixtureValue(getTeamById(anvils.id)), ownerUid: null },
        { computerTemplateId: "orc-reroll-roster" },
      ],
    });

    await expect(startOffSeason(league, { random: seeded })).rejects.toThrow(
      "Altdorf Anvils must finish another competition or redraft first."
    );
  });

  it("keeps a team with a redraft waiting out of other competitions", async () => {
    const { league, anvils } = await finishedLeague();
    await startOffSeason(league, { random: seeded });

    await expect(
      createCompetition({
        type: "league",
        name: "Summer League",
        organizerUid: null,
        entrants: [
          { team: fixtureValue(getTeamById(anvils.id)), ownerUid: null },
          { computerTemplateId: "orc-reroll-roster" },
        ],
      })
    ).rejects.toThrow("Altdorf Anvils has a redraft waiting for its league's next season.");
  });

  it("treats a club in an ordinary league like any team, but not the club's own home league", async () => {
    const { league, anvils } = await finishedLeague();
    const club = fixtureValue(getTeamById(anvils.id));
    club.club = {};
    await saveTeam(club);
    expect(canStartOffSeason(league)).toBe(true);

    club.club = { league: { season: 1, rivalIds: [], benchIds: [], leagueId: league.id, history: [] } };
    await saveTeam(club);
    expect(canStartOffSeason(league)).toBe(false);
  });
});
