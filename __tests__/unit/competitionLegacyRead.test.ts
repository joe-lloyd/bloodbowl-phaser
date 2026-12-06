import { fixtureValue } from "../../src/testing/fixtureValue";
import { beforeEach, describe, expect, it } from "vitest";

import {
  getCompetition,
  saveCompetition,
} from "../../src/competition/repository";
import {
  type LeagueDoc,
  type TournamentDoc,
} from "../../src/competition/types";

beforeEach(() => {
  localStorage.clear();
});

const legacyDocs = [
  ["league", "legacy-league", legacyLeagueDoc()],
  ["tournament", "legacy-cup", legacyTournamentDoc()],
] as const;

function legacyLeagueDoc(): LeagueDoc {
  return {
    id: "legacy-league",
    type: "league",
    name: "Legacy League",
    organizerUid: null,
    participantUids: [],
    status: "active",
    entrants: [
      {
        id: "e1",
        teamId: "home",
        name: "Home",
        rosterName: "Human",
        seed: 1,
        source: "local",

        team: { id: "home", name: "Home", players: [{ id: "p1" }] },
      } as unknown as LeagueDoc["entrants"][number],
    ],
    fixtures: [],
    standings: [],
    points: { win: 3, draw: 1, loss: 0 },
    createdAt: 1,
    updatedAt: 1,
  };
}

function legacyTournamentDoc(): TournamentDoc {
  return {
    id: "legacy-cup",
    type: "tournament",
    name: "Legacy Cup",
    organizerUid: null,
    participantUids: [],
    status: "active",
    format: "single-elimination",
    entrants: [
      {
        id: "e1",
        teamId: "home",
        name: "Home",
        rosterName: "Human",
        seed: 1,
        source: "local",
        team: { id: "home", name: "Home", players: [{ id: "p1" }] },
      } as unknown as TournamentDoc["entrants"][number],
    ],
    fixtures: [],
    standings: [],
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("reading a legacy embedded-roster competition document", () => {
  it.each(legacyDocs)(
    "converts a legacy %s's entrants, dropping the embedded roster, and writes the converted shape back on save",
    async (type, id, doc) => {
      localStorage.setItem("bloodbowl_competitions", JSON.stringify({ [`${type}:${id}`]: doc }));

      const loaded = fixtureValue(await getCompetition(type, id));
      const [entrant] = loaded.entrants;
      expect(fixtureValue(entrant)).not.toHaveProperty("team");
      expect(fixtureValue(entrant).ownerUid).toBeNull();
      expect(fixtureValue(entrant).teamId).toBe("home");

      await saveCompetition(loaded);
      const raw = JSON.parse(fixtureValue(localStorage.getItem("bloodbowl_competitions")));
      expect(raw[`${type}:${id}`].entrants[0]).not.toHaveProperty("team");
    }
  );
});
