import { describe, expect, it } from "vitest";
import { dehydrateTeam, readStoredTeam } from "../../src/data/persistence/teamPersistence";
import { InjuryType } from "../../src/types/Player";
import { RosterName, type Team } from "../../src/types/Team";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { TeamBuilder } from "../utils/test-builders";

const roundTrip = (team: Team) => readStoredTeam(structuredClone(dehydrateTeam(team))).team;

describe("saving departed players", () => {
  it("keeps recorded departures through a save and reload", () => {
    const team = new TeamBuilder().withPlayers(3).build();
    const gone = fixtureValue(team.players[2]);
    team.players = team.players.slice(0, 2);
    team.departed = [{ player: gone, reason: "fired", at: 1_700_000_000_000, refund: 50_000 }];
    const loaded = roundTrip(team);
    expect(loaded.departed).toHaveLength(1);
    expect(loaded.departed?.[0]).toMatchObject({ reason: "fired", at: 1_700_000_000_000, refund: 50_000 });
    expect(loaded.departed?.[0]?.player).toMatchObject({ id: gone.id, playerName: gone.playerName, number: gone.number });
  });

  it("records a league player who died when the team reloads without them", () => {
    const team = new TeamBuilder().withPlayers(3).build();
    team.advancementMode = "advanced-league";
    const dead = fixtureValue(team.players[1]);
    dead.injuries = [InjuryType.DEAD];
    team.playedGames = [{
      id: "g1",
      playedAt: 1_700_000_100_000,
      kind: "local",
      opponent: { name: "Gouged Eye Grinders", rosterName: RosterName.ORC },
      score: { own: 0, opponent: 2 },
      outcome: "loss",
      players: [{ playerId: dead.id, name: dead.playerName, number: dead.number, touchdowns: 0, casualties: 0, completions: 0, interceptions: 0, mvp: false, injured: true }],
    }];
    const loaded = roundTrip(team);
    expect(loaded.players.map((p) => p.id)).not.toContain(dead.id);
    expect(loaded.departed?.[0]).toMatchObject({ reason: "died", opponent: "Gouged Eye Grinders", at: 1_700_000_100_000 });
    expect(roundTrip(loaded).departed).toHaveLength(1);
  });
});
