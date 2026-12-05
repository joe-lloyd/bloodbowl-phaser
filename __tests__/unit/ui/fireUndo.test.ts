import { describe, expect, it } from "vitest";
import { fireFromTeam, rehire } from "../../../src/ui/components/TeamBuilder/fireUndo";
import type { Team } from "../../../src/types/Team";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { TeamBuilder } from "../../utils/test-builders";

function draftTeam(): Team {
  const team = new TeamBuilder().withPlayers(3).withTreasury(100_000).build();
  team.players = team.players.map((player) => ({ ...player, cost: 70_000 }));
  return team;
}

function fired(team: Team, playerId: string) {
  const result = fireFromTeam(team, playerId);
  if (result.kind !== "fired") throw new Error(`expected a fire, got ${result.kind}`);
  return result;
}

describe("firing a player with undo", () => {
  it("refunds a draft team and gives the exact team back on undo", () => {
    const team = draftTeam();
    const target = fixtureValue(team.players[1]);
    const result = fired(team, target.id);
    expect(result.team.players.map((p) => p.id)).not.toContain(target.id);
    expect(result.team.treasury).toBe(170_000);
    const back = rehire(result.team, result.fired);
    expect(back.treasury).toBe(100_000);
    expect(back.players.find((p) => p.id === target.id)?.number).toBe(target.number);
  });

  it("gives no refund once the team has played", () => {
    const team = { ...draftTeam(), firstMatchPlayedAt: 1 };
    const target = fixtureValue(team.players[0]);
    const result = fireFromTeam(team, target.id);
    if (result.kind === "fired") {
      expect(result.team.treasury).toBe(100_000);
      expect(rehire(result.team, result.fired).treasury).toBe(100_000);
    } else {
      expect(result.kind).toBe("refused");
    }
  });

  it("brings a player back on a free number when their shirt was taken meanwhile", () => {
    const team = draftTeam();
    const target = fixtureValue(team.players[0]);
    const result = fired(team, target.id);
    const other = fixtureValue(result.team.players[0]);
    const moved = { ...result.team, players: result.team.players.map((p) => (p.id === other.id ? { ...p, number: target.number } : p)) };
    const back = rehire(moved, result.fired);
    const numbers = back.players.map((p) => p.number);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(back.players.some((p) => p.id === target.id)).toBe(true);
  });
});
