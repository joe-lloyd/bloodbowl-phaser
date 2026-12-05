import { describe, expect, it } from "vitest";
import { DEPARTED_KEPT, addDeparture, formerPlayers, recordDeaths } from "../../../src/game/rules/departures";
import { uniquePlayerId } from "../../../src/game/rules/playerSlots";
import type { PlayedGame } from "../../../src/game/progression/matchHistory";
import { InjuryType } from "../../../src/types/Player";
import { type DepartedPlayer, RosterName } from "../../../src/types/Team";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { TeamBuilder } from "../../utils/test-builders";

function game({ id, playedAt, opponent }: { id: string; playedAt: number; opponent: string }, lines: [string, string, number][]): PlayedGame {
  return {
    id,
    playedAt,
    kind: "local",
    opponent: { name: opponent, rosterName: RosterName.ORC },
    score: { own: 1, opponent: 0 },
    outcome: "win",
    players: lines.map(([playerId, name, number]) => ({
      playerId, name, number, touchdowns: 1, casualties: 0, completions: 0, interceptions: 0, mvp: false, injured: true,
    })),
  };
}

describe("recording departed players", () => {
  it("records a dead player once, with the last game they played in", () => {
    const team = new TeamBuilder().withPlayers(3).build();
    const dead = { ...fixtureValue(team.players[0]), injuries: [InjuryType.DEAD] };
    team.playedGames = [
      game({ id: "g1", playedAt: 100, opponent: "Old Foes" }, [[dead.id, dead.playerName, 1]]),
      game({ id: "g2", playedAt: 200, opponent: "Skavenblight Scramblers" }, [[dead.id, dead.playerName, 1]]),
    ];
    const departed = fixtureValue(recordDeaths(team, [dead]));
    expect(departed).toHaveLength(1);
    expect(departed[0]).toMatchObject({ reason: "died", at: 200, opponent: "Skavenblight Scramblers" });
    expect(recordDeaths({ ...team, departed }, [dead])).toBe(departed);
  });

  it("does not record journeymen who leave after a game", () => {
    const team = new TeamBuilder().withPlayers(2).build();
    const journeyman = { ...fixtureValue(team.players[0]), id: "t-journeyman-9", playerKind: "journeyman" as const };
    expect(recordDeaths(team, [journeyman])).toBeUndefined();
  });

  it("records a journeyman who was hired for good and then died", () => {
    const team = new TeamBuilder().withPlayers(2).build();
    const hired = { ...fixtureValue(team.players[0]), id: "t-journeyman-9", playerKind: "roster" as const, injuries: [InjuryType.DEAD] };
    expect(recordDeaths(team, [hired])?.map((entry) => entry.player.id)).toEqual(["t-journeyman-9"]);
  });

  it("keeps only the most recent departures", () => {
    const team = new TeamBuilder().withPlayers(1).build();
    const player = fixtureValue(team.players[0]);
    let departed: DepartedPlayer[] = [];
    for (let index = 0; index < DEPARTED_KEPT + 5; index++)
      departed = addDeparture({ departed }, { player: { ...player, id: `p${String(index)}` }, reason: "fired" });
    expect(departed).toHaveLength(DEPARTED_KEPT);
    expect(departed.at(-1)?.player.id).toBe(`p${String(DEPARTED_KEPT + 4)}`);
  });
});

describe("listing former players", () => {
  it("lists recorded departures newest first, then players only match history remembers", () => {
    const team = new TeamBuilder().withPlayers(2).build();
    const onRoster = fixtureValue(team.players[0]);
    const base = fixtureValue(team.players[1]);
    team.players = [onRoster];
    team.departed = [
      { player: { ...base, id: "fired-1" }, reason: "fired", at: 10 },
      { player: { ...base, id: "dead-1" }, reason: "died", at: 20 },
    ];
    team.playedGames = [
      game({ id: "g1", playedAt: 5, opponent: "Karak Hammers" }, [
        [onRoster.id, onRoster.playerName, 1],
        ["dead-1", "Already recorded", 2],
        ["team-journeyman-7", "Journeyman #7", 7],
        ["gone-early", "Fritz Adler", 4],
      ]),
    ];
    const former = formerPlayers(team);
    expect(former.map((item) => item.id)).toEqual(["dead-1", "fired-1", "gone-early"]);
    expect(former[2]).toMatchObject({ kind: "left", name: "Fritz Adler", number: 4, opponent: "Karak Hammers" });
  });
});

describe("ids for new players", () => {
  it("never reuses the id of a player who left or appears in match history", () => {
    const team = new TeamBuilder().withPlayers(1).build();
    const gone = { ...fixtureValue(team.players[0]), id: "t-player-2" };
    team.departed = [{ player: gone, reason: "died" }];
    team.playedGames = [game({ id: "g1", playedAt: 1, opponent: "Karak Hammers" }, [["t-player-3", "Fritz Adler", 3]])];
    expect(uniquePlayerId(team, "t-player-2")).toBe("t-player-2-2");
    expect(uniquePlayerId(team, "t-player-3")).toBe("t-player-3-2");
    expect(uniquePlayerId(team, "t-player-4")).toBe("t-player-4");
  });
});
