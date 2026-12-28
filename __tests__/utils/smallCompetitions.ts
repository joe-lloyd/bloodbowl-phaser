import { computeStandings, generateRoundRobin, generateSingleElimination } from "../../src/competition/logic";
import type { CompetitionEntrant, LeagueDoc, LeaguePoints, TournamentDoc } from "../../src/competition/types";

export function club(id: string, seed: number, name = `Club ${id}`): CompetitionEntrant {
  return { id, teamId: id, ownerUid: null, name, rosterName: "Human", seed };
}

const clubs = (ids: readonly string[]) => ids.map((id, index) => club(id, index + 1));

const shared = { organizerUid: null, participantUids: [], createdAt: 1, updatedAt: 1 };

export function cup(ids: readonly string[]): TournamentDoc {
  const entrants = clubs(ids);
  return {
    ...shared, id: "cup", type: "tournament", name: "Cup", status: "active", format: "single-elimination",
    entrants, fixtures: generateSingleElimination(entrants), standings: [],
  };
}

export function smallLeague(ids: readonly string[], points: LeaguePoints): LeagueDoc {
  const entrants = clubs(ids);
  const fixtures = generateRoundRobin(entrants);
  return {
    ...shared, id: "league", type: "league", name: "League", status: "active",
    entrants, fixtures, standings: computeStandings(entrants, fixtures, points), points,
  };
}
