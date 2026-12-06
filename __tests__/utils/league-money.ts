import { vi } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import {
  computeStandings,
  generateRoundRobin,
} from "../../src/competition/logic";
import { saveCompetition } from "../../src/competition/repository";
import {
  type CompetitionContext,
  type CompetitionEntrant,
  type LeagueDoc,
} from "../../src/competition/types";
import { saveTeams } from "../../src/game/managers/TeamManager";
import { type Team } from "../../src/types/Team";

export function fixedDice(...rolls: number[]) {
  const queue = [...rolls];
  return {
    rollDie: vi.fn<[sides: number], number>((sides) => {
      const roll = queue.shift();
      if (roll === undefined) throw new Error("No fixed roll left.");
      if (roll < 1 || roll > sides)
        throw new Error(`Bad d${String(sides)}: ${String(roll)}`);
      return roll;
    }),
    rollMultipleDice: vi.fn<[...args: unknown[]], undefined>(),
    getSeed: vi.fn<[], number>(() => 1),
  };
}

export function entrantsFor(teams: Team[]): CompetitionEntrant[] {
  return teams.map((team, index) => ({
    id: `local:${team.id}`,
    teamId: team.id,
    ownerUid: null,
    name: team.name,
    rosterName: team.rosterName,
    seed: index + 1,
  }));
}

export async function league(id: string, teams: Team[]): Promise<CompetitionContext> {
  await saveTeams(teams);
  const entrants = entrantsFor(teams);
  const fixtures = generateRoundRobin(entrants);
  const doc: LeagueDoc = {
    id,
    type: "league",
    name: id,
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
  await saveCompetition(doc);
  const first = fixtureValue(fixtures.find(
    (fixture) => fixture.homeEntrantId === fixtureValue(entrants[0]).id
  ));
  return { competitionType: "league", competitionId: id, fixtureId: first.id };
}
