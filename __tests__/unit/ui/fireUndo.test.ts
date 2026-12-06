import { describe, expect, it } from "vitest";
import { fireFromTeam, undoable } from "../../../src/ui/components/TeamBuilder/fireUndo";
import { RosterName, type Team } from "../../../src/types/Team";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { TeamBuilder } from "../../utils/test-builders";

function draftTeam(): Team {
  const team = new TeamBuilder().withPlayers(3).withTreasury(100_000).build();
  team.players = team.players.map((player) => ({ ...player, cost: 70_000 }));
  return team;
}

function fire(team: Team, playerId: string, now?: number) {
  const result = fireFromTeam(team, playerId, now);
  if (result.kind !== "fired") throw new Error(`expected a fire, got ${result.kind}`);
  return result.fired;
}

describe("firing a player with undo", () => {
  it("refunds a draft team and keeps the team from before the fire", () => {
    const team = draftTeam();
    const target = fixtureValue(team.players[1]);
    const fired = fire(team, target.id);
    expect(fired.after.players.map((p) => p.id)).not.toContain(target.id);
    expect(fired.after.treasury).toBe(170_000);
    expect(fired.before).toBe(team);
  });

  it("refuses to fire a Sevens player once the team has played", () => {
    const team = { ...draftTeam(), firstMatchPlayedAt: 1 };
    expect(fireFromTeam(team, fixtureValue(team.players[0]).id)).toEqual({
      kind: "refused",
      reason: "Sevens teams cannot fire players after a game.",
    });
  });

  it("records a fire on a team that has played, and Undo takes the record back", () => {
    const built = new TeamBuilder().withPlayers(3).build();
    const team = {
      ...built,
      rosterName: RosterName.HUMAN,
      firstMatchPlayedAt: 1,
      players: built.players.map((player) => ({ ...player, positionName: "Human Blitzer" })),
    };
    const target = fixtureValue(team.players[2]);
    const fired = fire(team, target.id, 1234);
    expect(fired.after.departed).toEqual([{ player: target, reason: "fired", at: 1234 }]);
    expect(fired.before.departed).toBeUndefined();
  });

  it("does not record a fire while the team is still a draft", () => {
    const team = draftTeam();
    const fired = fire(team, fixtureValue(team.players[0]).id);
    expect(fired.after.departed).toBeUndefined();
  });

  it("offers undo only while the team is exactly as the fire left it", () => {
    const team = draftTeam();
    const fired = fire(team, fixtureValue(team.players[0]).id);
    expect(undoable(fired.after, fired)).toBe(fired);
    const edited = { ...fired.after, treasury: fired.after.treasury - 50_000 };
    expect(undoable(edited, fired)).toBeNull();
    expect(undoable(fired.after, null)).toBeNull();
  });
});
