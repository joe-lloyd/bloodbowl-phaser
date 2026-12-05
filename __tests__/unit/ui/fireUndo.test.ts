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

function fire(team: Team, playerId: string) {
  const result = fireFromTeam(team, playerId);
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

  it("gives no refund once the team has played", () => {
    const team = { ...draftTeam(), firstMatchPlayedAt: 1 };
    const result = fireFromTeam(team, fixtureValue(team.players[0]).id);
    if (result.kind === "fired") expect(result.fired.after.treasury).toBe(100_000);
    else expect(result.kind).toBe("refused");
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
    const result = fireFromTeam(team, target.id, 1234);
    if (result.kind !== "fired") throw new Error(`expected a fire, got ${result.kind}`);
    expect(result.fired.after.departed).toEqual([{ player: target, reason: "fired", at: 1234 }]);
    expect(result.fired.before.departed).toBeUndefined();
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
