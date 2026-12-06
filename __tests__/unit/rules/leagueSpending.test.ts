import { fixtureValue } from "../../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { getRosterByRosterName } from "../../../src/data/RosterTemplates";
import { createPlayer, type PlayerTemplate } from "../../../src/types/Player";
import { RosterName, type Team, createTeam } from "../../../src/types/Team";
import {
  draftListPlayers,
  hirePlayer,
  priceOf,
  purchase,
} from "../../../src/game/rules/teamPricing";
import { stampFirstCompletedMatch } from "../../../src/game/rules/teamLifecycle";
import { Inducement } from "../../../src/types/Inducements";

const position = (name: string, roster: RosterName = RosterName.HUMAN): PlayerTemplate =>
  fixtureValue(
    getRosterByRosterName(roster).playerTemplates.find((template) => template.positionName === name)
  );

function leagueTeam(treasury: number, positions: string[], roster: RosterName = RosterName.HUMAN): Team {
  const team = createTeam(
    "League",
    roster,
    { primary: 0, secondary: 0 },
    50_000,
    treasury,
    "sevens-skill-selection"
  );
  team.players = positions.map((name, index) =>
    createPlayer(position(name, roster), team.id, index + 1)
  );
  stampFirstCompletedMatch(team, 1);
  return team;
}

const LINEMEN = (count: number) => Array.from({ length: count }, () => "Human Lineman");

describe("between league fixtures", () => {
  it("hires a Blitzer with exactly its 85,000 Hiring Fee in the Treasury", () => {
    const team = leagueTeam(85_000, LINEMEN(6));
    const hired = hirePlayer(team, position("Human Blitzer"));
    expect(hired.amount).toBe(85_000);
    expect(team.treasury).toBe(0);
    expect(draftListPlayers(team)).toHaveLength(7);
    expect(team.players.at(-1)).toMatchObject({
      positionName: "Human Blitzer",
      number: 7,
      cost: 85_000,
    });
  });

  it.each(["reroll", "dedicated-fan"] as const)(
    "refuses a %s, and changes nothing",
    (type) => {
      const team = leagueTeam(250_000, LINEMEN(7));
      const before = structuredClone(team);
      expect(priceOf(team, { type }).amount).toBeNull();
      expect(purchase(team, { type }).amount).toBeNull();
      expect(team).toEqual(before);
    }
  );

  it("refuses a player the Treasury cannot pay, and changes nothing", () => {
    const team = leagueTeam(80_000, LINEMEN(6));
    const hired = hirePlayer(team, position("Human Blitzer"));
    expect(hired).toEqual({
      amount: null,
      reason: "Not enough gold in the treasury.",
    });
    expect(team.treasury).toBe(80_000);
    expect(team.players).toHaveLength(6);
  });

  it("refuses a coach the Treasury cannot pay", () => {
    const team = leagueTeam(15_000, LINEMEN(7));
    expect(purchase(team, { type: "coach" })).toEqual({
      amount: null,
      reason: "Not enough gold in the treasury.",
    });
    expect(team.treasury).toBe(15_000);
    expect(team.coaches).toBe(0);
  });

  it("refuses a 12th permanently hired player", () => {
    const team = leagueTeam(500_000, LINEMEN(11));
    const hired = hirePlayer(team, position("Human Lineman"));
    expect(hired).toEqual({
      amount: null,
      reason: "A Sevens team may have at most 11 permanently hired players.",
    });
    expect(team.treasury).toBe(500_000);
    expect(team.players).toHaveLength(11);
  });

  it("refuses a position over its QTY", () => {
    const team = leagueTeam(500_000, [
      ...LINEMEN(5),
      "Human Blitzer",
      "Human Blitzer",
    ]);
    expect(hirePlayer(team, position("Human Blitzer"))).toEqual({
      amount: null,
      reason:
        "Human Blitzer: the Human roster allows 0-2, and this team has 2.",
    });
    expect(team.treasury).toBe(500_000);
  });

  it("refuses a second Big Guy on a roster that allows one", () => {
    const team = leagueTeam(500_000, [...Array.from({ length: 6 }, () => "Beastmen"), "Chaos Troll"], RosterName.CHAOS_CHOSEN);
    expect(hirePlayer(team, position("Chaos Ogre", RosterName.CHAOS_CHOSEN))).toEqual({
      amount: null,
      reason: "Chaos Chosen teams may have at most 1 Big Guy.",
    });
    expect(team.players).toHaveLength(7);
  });

  it("refuses an Insignificant player who would outnumber the rest", () => {
    const team = leagueTeam(
      500_000,
      ["Snotling Lineman", "Snotling Lineman", "Snotling Lineman", "Fungus Flinga", "Fun-hoppa", "Stilty Runna"],
      RosterName.SNOTLING
    );
    expect(hirePlayer(team, position("Snotling Lineman", RosterName.SNOTLING))).toEqual({
      amount: null,
      reason: "A Team Draft List may not have more Insignificant players than players without Insignificant.",
    });
    expect(hirePlayer(team, position("Fungus Flinga", RosterName.SNOTLING)).amount).toBe(30_000);
  });

  it("refuses a fifth player without the Lineman keyword (D3)", () => {
    const team = leagueTeam(500_000, [
      ...LINEMEN(3),
      "Human Blitzer",
      "Human Blitzer",
      "Human Thrower",
      "Human Catcher",
    ]);
    expect(hirePlayer(team, position("Human Catcher"))).toEqual({
      amount: null,
      reason:
        "A Sevens team may have at most 4 players without the Lineman keyword.",
    });

    expect(hirePlayer(team, position("Human Lineman")).amount).toBe(50_000);
    expect(team.treasury).toBe(450_000);
  });

  it("does not count a dead player; a Journeyman waiting on an offer holds a slot but is off the Team Draft List", () => {
    const team = leagueTeam(500_000, LINEMEN(11));
    fixtureValue(team.players[0]).injuries.push("Dead");
    const journeyman = team.players[1];
    fixtureValue(journeyman).playerKind = "journeyman";
    team.pendingDevelopment = [
      {
        id: "journeyman-m-1",
        kind: "journeyman-offer",
        playerId: fixtureValue(journeyman).id,
        matchId: "m",
        createdAt: 1,
      },
    ];
    expect(draftListPlayers(team)).toHaveLength(9);
    expect(hirePlayer(team, position("Human Lineman")).amount).toBe(50_000);
  });

});

describe("roster slots and player identity", () => {
  it("counts a Journeyman waiting on an offer against a new hire, so no hire gets a number above 11", () => {
    const team = leagueTeam(500_000, LINEMEN(6));
    const journeyman = createPlayer(position("Human Lineman"), team.id, 7);
    journeyman.id = `${team.id}-journeyman-7`;
    journeyman.playerKind = "journeyman";
    team.players.push(journeyman);
    team.pendingDevelopment = [
      {
        id: "journeyman-m-7",
        kind: "journeyman-offer",
        playerId: journeyman.id,
        matchId: "m",
        createdAt: 1,
      },
    ];
    for (let hire = 0; hire < 4; hire++)
      expect(hirePlayer(team, position("Human Lineman")).amount).toBe(50_000);
    expect(team.players.map((p) => p.number).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
    const fifth = hirePlayer(team, position("Human Lineman"));
    expect(fifth.amount).toBeNull();
    expect(fifth.reason).toMatch(/waiting on a hiring decision/);
    expect(team.treasury).toBe(300_000);
    expect(team.players).toHaveLength(11);
  });

  it("gives a hire an id no player has, after a player moved to another number", () => {
    const team = leagueTeam(500_000, LINEMEN(6));

    fixtureValue(team.players[0]).number = 9;
    const hired = hirePlayer(team, position("Human Lineman"));
    expect(hired.player?.number).toBe(1);
    const ids = team.players.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("draft-only allowances", () => {
  it("a draft list may still hold a third Blitzer while it is built", () => {
    const team = leagueTeam(500_000, [
      ...LINEMEN(5),
      "Human Blitzer",
      "Human Blitzer",
    ]);
    delete team.firstMatchPlayedAt;
    expect(hirePlayer(team, position("Human Blitzer")).amount).toBe(85_000);
  });

  it("a Matched Play team buys inducements at the draft only", () => {
    const team = leagueTeam(500_000, LINEMEN(7));
    team.advancementMode = "matched-play";
    expect(
      priceOf(team, { type: "inducement", inducement: Inducement.BRIBE })
    ).toEqual({
      amount: null,
      reason: "Inducements go on the draft list only at the draft.",
    });
    delete team.firstMatchPlayedAt;
    expect(
      priceOf(team, { type: "inducement", inducement: Inducement.BRIBE }).amount
    ).toBe(100_000);
  });
});
