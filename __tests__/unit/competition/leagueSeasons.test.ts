import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/firebase/config", () => ({
  isFirebaseConfigured: vi.fn(() => false),
  getDb: vi.fn(),
}));

import { createCompetition } from "../../../src/competition/create";
import { createComputerTeamFromTemplate } from "../../../src/competition/computerTeamTemplates";
import { fixtureContext } from "../../../src/competition/fixtureContext";
import {
  confirmLeagueRedraft,
  pendingRedraftBudget,
  startNextSeason,
  startOffSeason,
  waitingForRedraft,
} from "../../../src/competition/leagueSeasons";
import { getCompetition } from "../../../src/competition/repository";
import { recordCompetitionFixture } from "../../../src/competition/resultRecording";
import type { LeagueDoc } from "../../../src/competition/types";
import { getTeamById, saveTeam } from "../../../src/game/managers/TeamManager";
import { computerRedraftChoice } from "../../../src/game/rules/redraft";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import type { Team } from "../../../src/types/Team";

const seeded = () => 0.5;

async function humanTeam(templateId: string, name: string): Promise<Team> {
  const team = createComputerTeamFromTemplate(templateId, {});
  delete team.computerCoached;
  team.name = name;
  await saveTeam(team);
  return team;
}

function clearPostGame(teamId: string): Promise<void> {
  const team = fixtureValue(getTeamById(teamId));
  team.pendingDevelopment = [];
  return saveTeam(team);
}

async function playOut(league: LeagueDoc): Promise<LeagueDoc> {
  for (let guard = 0; guard < 40; guard++) {
    const current = fixtureValue(await getCompetition("league", league.id));
    const fixture = current.fixtures.find((candidate) => candidate.status === "ready");
    if (!fixture) return current.type === "league" ? current : league;
    await recordCompetitionFixture({
      context: fixtureContext({ competition: current, fixtureId: fixture.id, playedVia: "reported" }),
      homeScore: 1,
      awayScore: 0,
    });
    for (const entrant of current.entrants) await clearPostGame(entrant.teamId);
  }
  throw new Error("The league did not finish.");
}

async function finishedLeague() {
  const anvils = await humanTeam("human-reroll-mix-roster", "Altdorf Anvils");
  const tusks = await humanTeam("orc-reroll-roster", "Gutrot Tusks");
  const created = await createCompetition({
    type: "league",
    name: "Reikland League",
    organizerUid: null,
    entrants: [
      { team: anvils, ownerUid: null },
      { team: tusks, ownerUid: null },
      { computerTemplateId: "human-reroll-mix-roster" },
      { computerTemplateId: "orc-reroll-roster" },
    ],
  });
  if (created.type !== "league") throw new Error("not a league");
  const league = await playOut(created);
  return { league, anvils, tusks };
}

describe("a local league's next season", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("redrafts computer teams at once and leaves each coach's team waiting", async () => {
    const { league, anvils, tusks } = await finishedLeague();
    expect(league.status).toBe("complete");

    const offSeason = await startOffSeason(league, seeded);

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

  it("prices the redraft from the rulebook, scaled to the league's draft budget", async () => {
    const { league, anvils } = await finishedLeague();
    await startOffSeason(league, seeded);
    const team = fixtureValue(getTeamById(anvils.id));
    const pending = fixtureValue(team.pendingRedraft);
    team.treasury = 50_000;

    const bonus = 12_000 * pending.played + 12_000 * pending.wins + 6_000 * pending.draws;
    expect(pendingRedraftBudget(team, pending)).toBe(Math.min(780_000, 650_000 + bonus));
    team.treasury = 400_000;
    expect(pendingRedraftBudget(team, pending)).toBe(780_000);
  });

  it("refuses the next season until every coach has redrafted, then rolls the league over", async () => {
    const { league, anvils, tusks } = await finishedLeague();
    const offSeason = await startOffSeason(league, seeded);
    await expect(startNextSeason(offSeason)).rejects.toThrow(/Still waiting for/);

    for (const team of [anvils, tusks]) {
      const current = fixtureValue(getTeamById(team.id));
      const budget = pendingRedraftBudget(current, fixtureValue(current.pendingRedraft));
      await confirmLeagueRedraft(team.id, computerRedraftChoice(current, budget));
      expect(getTeamById(team.id)?.pendingRedraft).toBeUndefined();
    }
    const ready = fixtureValue(await getCompetition("league", league.id));
    if (ready.type !== "league") throw new Error("not a league");
    expect(waitingForRedraft(ready)).toEqual([]);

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
    expect(old.type === "league" && old.nextSeasonId).toBe(next.id);
  });
});
