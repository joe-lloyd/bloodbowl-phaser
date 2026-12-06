import { fixtureValue } from "../../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import {
  NO_CHANGE,
  nextSelectionToForward,
  isValidSelectionClaim,
} from "../../../src/network/OnlineMatch";
import { createTestPlayer } from "../../fixtures/players";
import { TeamBuilder } from "../../utils/test-builders";

describe("nextSelectionToForward", () => {
  const myTeamId = "my-team";
  const opponentTeamId = "their-team";

  it("forwards selecting one of my own team's players", () => {
    const player = createTestPlayer({ id: "p1", teamId: myTeamId });
    expect(nextSelectionToForward(myTeamId, null, player)).toBe("p1");
  });

  it("does not forward selecting an opponent's player (local inspection only)", () => {
    const player = createTestPlayer({ id: "p1", teamId: opponentTeamId });
    expect(nextSelectionToForward(myTeamId, null, player)).toBe(NO_CHANGE);
  });

  it("forwards a deselection that follows a previously-sent own selection", () => {
    expect(nextSelectionToForward(myTeamId, "p1", null)).toBeNull();
  });

  it("suppresses a deselection when nothing own-team was sent before", () => {
    expect(nextSelectionToForward(myTeamId, null, null)).toBe(NO_CHANGE);
  });

  it("suppresses re-selecting the same already-forwarded player", () => {
    expect(
      nextSelectionToForward(
        myTeamId,
        "p1",
        createTestPlayer({ id: "p1", teamId: myTeamId })
      )
    ).toBe(NO_CHANGE);
  });

  it("forwards switching from one own player to another", () => {
    const nextPlayer = createTestPlayer({ id: "p2", teamId: myTeamId });
    expect(nextSelectionToForward(myTeamId, "p1", nextPlayer)).toBe("p2");
  });

  it("switching from my own player to an opponent's clears via the intervening deselect", () => {
    const own = createTestPlayer({ id: "p1", teamId: myTeamId });
    const opponent = createTestPlayer({ id: "p9", teamId: opponentTeamId });
    expect([
      nextSelectionToForward(myTeamId, null, own),
      nextSelectionToForward(myTeamId, "p1", null),
      nextSelectionToForward(myTeamId, null, opponent),
    ]).toEqual(["p1", null, NO_CHANGE]);
  });
});

describe("isValidSelectionClaim", () => {
  const team1 = new TeamBuilder().withId("team-1").withPlayers(2).build();
  const team2 = new TeamBuilder().withId("team-2").withPlayers(2).build();
  const teams = [team1, team2];

  it("accepts a deselection (null) unconditionally", () => {
    expect(isValidSelectionClaim(null, team1.id, teams)).toBe(true);
  });

  it.each([
    {
      name: "accepts a player that belongs to the claimed sender's team",
      playerId: fixtureValue(team1.players[0]).id,
      expected: true,
    },
    {
      name: "rejects a player that belongs to the OTHER team",
      playerId: fixtureValue(team2.players[0]).id,
      expected: false,
    },
    {
      name: "rejects an unknown/forged player id",
      playerId: "no-such-player",
      expected: false,
    },
  ])("a selection claim from team-1: $name", ({ playerId, expected }) => {
    expect(isValidSelectionClaim(playerId, team1.id, teams)).toBe(expected);
  });
});
