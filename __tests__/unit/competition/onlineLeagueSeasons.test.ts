import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/firebase/config", () => ({
  isFirebaseConfigured: vi.fn(() => false),
  getDb: vi.fn(),
}));

import {
  beginRedraft,
  confirmLeagueRedraft,
  dropFromNextSeason,
  pendingRedraftBudget,
  startNextSeason,
  startOffSeason,
  waitingForRedraft,
} from "../../../src/competition/leagueSeasons";
import { getCompetition, saveCompetition } from "../../../src/competition/repository";
import {
  claimOwnEntries,
  releaseFinishedEntries,
  releaseStaleRedrafts,
} from "../../../src/competition/teamLocks";
import { createCompetition } from "../../../src/competition/create";
import type { LeagueDoc } from "../../../src/competition/types";
import { ORGANIZER, finishedOnlineLeague } from "../../utils/finishedLeague";
import { getTeamById, saveTeam } from "../../../src/game/managers/TeamManager";
import { computerRedraftChoice } from "../../../src/game/rules/redraft";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const seeded = () => 0.5;

async function stored(id: string): Promise<LeagueDoc> {
  const found = fixtureValue(await getCompetition("league", id));
  if (found.type !== "league") throw new Error("not a league");
  return found;
}

async function redraft(league: LeagueDoc, teamId: string): Promise<void> {
  const ready = await beginRedraft(league, teamId, seeded);
  const budget = pendingRedraftBudget(ready, fixtureValue(ready.pendingRedraft));
  await confirmLeagueRedraft(teamId, computerRedraftChoice(ready, budget));
}

describe("an online league's off-season", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("needs a deadline, and closes only the organizer's own and computer teams", async () => {
    const { league, own, amy, bot } = await finishedOnlineLeague();
    await expect(startOffSeason(league, { random: seeded })).rejects.toThrow(
      "Set a redraft deadline for the coaches."
    );

    const started = await startOffSeason(league, { random: seeded, deadlineDays: 7 });

    expect(started.offSeason?.redrafted).toEqual([`computer:${bot.id}`]);
    expect(started.offSeason?.deadline).toBeGreaterThan(Date.now());
    expect(getTeamById(own.id)?.pendingRedraft?.leagueId).toBe(league.id);
    expect(getTeamById(amy.id)?.pendingRedraft).toBeUndefined();
    expect(getTeamById(amy.id)?.players.every((player) => !player.seasons)).toBe(true);
    expect(waitingForRedraft(started).map((each) => each.name)).toEqual([
      "Organizer Oaks",
      "Amy Axes",
      "Bob Bashers",
    ]);
  });

  it("lets a coach close their own season once and mark it redrafted", async () => {
    const { league, amy } = await finishedOnlineLeague();
    const started = await startOffSeason(league, { random: seeded, deadlineDays: 7 });

    await beginRedraft(started, amy.id, seeded);
    await beginRedraft(started, amy.id, seeded);
    expect(getTeamById(amy.id)?.players.every((player) => player.seasons === 1)).toBe(true);
    await redraft(started, amy.id);

    const after = await stored(league.id);
    expect(after.offSeason?.redrafted).toContain(`coach:amy-uid:${amy.id}`);
  });

  it("drops a team only after the deadline, then starts the season without it", async () => {
    const { league, own, amy, bob } = await finishedOnlineLeague();
    const started = await startOffSeason(league, { random: seeded, deadlineDays: 7 });
    await redraft(started, own.id);
    await redraft(started, amy.id);
    const bobEntrant = `coach:bob-uid:${bob.id}`;
    await expect(dropFromNextSeason(await stored(league.id), bobEntrant)).rejects.toThrow(
      "Wait for the redraft deadline before dropping a team."
    );

    const late = await stored(league.id);
    await saveCompetition({ ...late, offSeason: { ...fixtureValue(late.offSeason), deadline: 1 } });
    await dropFromNextSeason(await stored(league.id), bobEntrant);
    const ready = await stored(league.id);
    expect(waitingForRedraft(ready)).toEqual([]);

    const next = await startNextSeason(ready);

    expect(next.status).toBe("active");
    expect(next.online?.places).toBe(3);
    expect(next.entrants.map((each) => [each.name, each.ownerUid])).toEqual([
      ["Organizer Oaks", ORGANIZER],
      ["Amy Axes", "amy-uid"],
      ["Computer Crushers", ORGANIZER],
    ]);
    expect(getTeamById(own.id)?.activeCompetitionId).toBe(next.id);
    expect(getTeamById(amy.id)?.activeCompetitionId).toBe(league.id);

    await releaseFinishedEntries();
    expect(getTeamById(amy.id)?.activeCompetitionId).toBe(next.id);
    await claimOwnEntries(next, "amy-uid");
    expect(getTeamById(amy.id)?.activeCompetitionId).toBe(next.id);
  });

  it("ignores a stale lock on the finished league when a coach redrafts", async () => {
    const { league, amy } = await finishedOnlineLeague();
    const stale = fixtureValue(getTeamById(amy.id));
    stale.activeCompetitionId = league.id;
    await saveTeam(stale);
    const started = await startOffSeason(league, { random: seeded, deadlineDays: 7 });

    await redraft(started, amy.id);

    expect(getTeamById(amy.id)?.pendingRedraft).toBeUndefined();
  });

  it("keeps a redrafted team out of other competitions until the next season", async () => {
    const { league, amy } = await finishedOnlineLeague();
    const started = await startOffSeason(league, { random: seeded, deadlineDays: 7 });
    await redraft(started, amy.id);

    await expect(
      createCompetition({
        type: "tournament",
        name: "Side Cup",
        organizerUid: null,
        entrants: [
          { team: fixtureValue(getTeamById(amy.id)), ownerUid: null },
          { computerTemplateId: "orc-reroll-roster" },
        ],
      })
    ).rejects.toThrow("Amy Axes is already entered in Online Cup.");
  });

  it("clears a dropped team's half-finished redraft", async () => {
    const { league, bob } = await finishedOnlineLeague();
    const started = await startOffSeason(league, { random: seeded, deadlineDays: 7 });
    await beginRedraft(started, bob.id, seeded);
    const late = await stored(league.id);
    await saveCompetition({ ...late, offSeason: { ...fixtureValue(late.offSeason), deadline: 1 } });
    await dropFromNextSeason(await stored(league.id), `coach:bob-uid:${bob.id}`);

    await releaseStaleRedrafts();

    expect(getTeamById(bob.id)?.pendingRedraft).toBeUndefined();
  });
});
