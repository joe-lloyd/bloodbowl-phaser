import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/firebase/config", () => ({
  isFirebaseConfigured: vi.fn(() => false),
  getDb: vi.fn(),
}));

import { createCompetition } from "../../src/competition/create";
import {
  canDeleteCompetition,
  deleteCompetition,
} from "../../src/competition/deleteCompetition";
import { getCompetition } from "../../src/competition/repository";
import { createComputerTeam } from "../fixtures/computerTeam";
import {
  getTeamById,
  loadTeams,
  saveTeam,
  setTeamRepository,
} from "../../src/game/managers/TeamManager";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { RosterName } from "../../src/types/Team";

beforeEach(() => {
  localStorage.clear();
  setTeamRepository(null);
});

async function leagueAgainstComputer() {
  const mine = createReadyMadeTeam(RosterName.HUMAN, "My Team", 0xaa2222);
  mine.advancementMode = "advanced-league";
  await saveTeam(mine);
  const rival = createComputerTeam({
    rosterName: RosterName.ORC,
    name: "Rival Orcs",
    primaryColour: 0x335577,
    advancementMode: "advanced-league",
  });
  const league = await createCompetition({
    type: "league",
    name: "Throwaway Season",
    organizerUid: null,
    entrants: [mine, rival].map((team) => ({ team, ownerUid: null })),
  });
  return { mine, league };
}

describe("deleting a competition", () => {
  it("removes the league, its computer teams and the lock on the coach's team", async () => {
    const { mine, league } = await leagueAgainstComputer();
    expect(getTeamById(mine.id)?.activeCompetitionId).toBe(league.id);
    expect(loadTeams().some((team) => team.computerCoached)).toBe(true);

    await deleteCompetition(league);

    expect(await getCompetition("league", league.id)).toBeNull();
    expect(getTeamById(mine.id)?.activeCompetitionId).toBeUndefined();
    expect(loadTeams().map((team) => team.name)).toEqual(["My Team"]);
  });

  it("is offered for a league against the computer, not for one another coach joined", async () => {
    const { league } = await leagueAgainstComputer();
    expect(canDeleteCompetition(league, null, loadTeams())).toBe(true);

    const shared = {
      ...league,
      organizerUid: "me",
      participantUids: ["me", "friend"],
    };
    expect(canDeleteCompetition(shared, "me", loadTeams())).toBe(false);
    expect(canDeleteCompetition({ ...shared, participantUids: ["me"] }, "friend", loadTeams())).toBe(false);
  });
});
