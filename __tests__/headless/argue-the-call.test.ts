import { defaultAnswer } from "../../src/network/decisionTimeouts";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GameEventNames } from "../../src/types/events";
import { type Scenario } from "../../src/types/Scenario";
import { PlayerStatus } from "../../src/types/Player";
import { playerBoxOf } from "../../src/game/rules/playerLocation";
import {
  besideProneSetup,
  diceRollTotals,
  forceDice,
} from "../utils/test-helpers";
import { argueTheCall, declareFoul } from "../utils/turnActions";
import { RosterName } from "../../src/types/Team";

const scenario: Scenario = {
  id: "argue-the-call",
  name: "Argue the Call",
  description: "two team 1 players beside a Prone opponent",
  setup: besideProneSetup(),
};

function foul(game: HeadlessGame, playerIndex: number, argue: number) {
  return foulWith(game, playerIndex, [argue]);
}

async function foulInFreshGame(argue: number) {
  const game = new HeadlessGame({ scenario, seed: 1 });
  return foul(game, 0, argue);
}

describe("Argue the Call", () => {
  it.each([1, 4])("still Sends-off the fouler on a %i", async (argue) => {
    const { fouler, response, argueRolls } = await foulInFreshGame(argue);

    expect(argueRolls).toEqual([argue]);
    expect(playerBoxOf(fixtureValue(fouler))).toBe("sent-off");
    expect(fixtureValue(fouler).gridPosition).toBeUndefined();
    expect(response.snapshot.activeTeamId).toBe("team2");
  });

  it.each([5, 6])(
    "returns the fouler to their square on a %i, still a Turnover",
    async (argue) => {
      const { fouler, response, argueRolls } = await foulInFreshGame(argue);

      expect(argueRolls).toEqual([argue]);
      expect(fixtureValue(fouler).status).toBe(PlayerStatus.ACTIVE);
      expect(fixtureValue(fouler).gridPosition).toEqual({ x: 10, y: 5 });
      expect(response.snapshot.activeTeamId).toBe("team2");
      expect(
        response.events.filter((event) => event.name === GameEventNames.UI_Turnover)
      ).toMatchObject([{ data: { reason: "Seen Fouling" } }]);
    }
  );

  it("tells the card both coaches watch each step, in order", async () => {
    const game = new HeadlessGame({ scenario, seed: 1 });
    const { fouler, response } = await foul(game, 0, 3);

    const call = {
      playerId: fixtureValue(fouler).id,
      teamId: "team1",
      cause: "foul",
    };
    expect(
      response.events
        .filter((e) => e.name === GameEventNames.RefereeCall)
        .map((e) => e.data)
    ).toMatchObject([
      { ...call, step: "called" },
      { ...call, step: "arguing" },
      { ...call, step: "argued", rolls: [3], swayed: false },
      { ...call, step: "outcome", result: "sent-off" },
    ]);
  });

  it("waits for the coach after the red card, and rolls nothing when they accept it", async () => {
    const game = new HeadlessGame({ scenario, seed: 1 });
    forceDice(game.ctx.rng, [1, 1, 6]);
    const fouler = fixtureValue(game.ctx.teams[0].players[0]);

    const spotted = await declareFoul(game, fouler.id, { x: 11, y: 5 });
    expect(spotted.pendingDecision).toMatchObject({
      type: "reaction",
      playerId: fouler.id,
      chooserTeamId: "team1",
      skill: "Argue the Call",
    });
    expect(playerBoxOf(fouler)).toBe("pitch");
    expect(defaultAnswer(fixtureValue(spotted.pendingDecision))).toEqual({
      type: "use-reaction",
      accept: true,
    });

    const response = await argueTheCall(game, spotted, false);
    const steps = response.events
      .filter((event) => event.name === GameEventNames.RefereeCall)
      .map((event) => event.data);
    expect(steps).toMatchObject([{ step: "called" }, { step: "outcome", result: "sent-off" }]);
    expect(diceRollTotals(response.events, (type) => type.startsWith("Argue"))).toEqual([]);
    expect(playerBoxOf(fouler)).toBe("sent-off");
    expect(response.snapshot.activeTeamId).toBe("team2");
  });

  it("never ejects the coach: a later Send-off is argued again", async () => {
    const game = new HeadlessGame({ scenario, seed: 1 });
    await foul(game, 0, 1);
    await game.execute({ type: "end-turn" });
    expect(game.snapshot().activeTeamId).toBe("team1");

    const { fouler, argueRolls } = await foul(game, 1, 6);

    expect(argueRolls).toEqual([6]);
    expect(fixtureValue(fouler).gridPosition).toEqual({ x: 10, y: 6 });
  });
});

describe("Bribery and Corruption", () => {
  const goblins: Scenario = {
    ...scenario,
    id: "bribery-and-corruption-argue",
    setup: {
      ...scenario.setup,
      team1Roster: RosterName.GOBLIN,

      team1Placements: [
        { playerIndex: 1, x: 10, y: 5 },
        { playerIndex: 2, x: 10, y: 6 },
      ],
    },
  };

  it("re-rolls an Argue the Call roll of 1", async () => {
    const game = new HeadlessGame({ scenario: goblins, seed: 1 });
    const { fouler, argueRolls } = await foulWith(game, 1, [1, 5]);

    expect(argueRolls).toEqual([1, 5]);
    expect(fixtureValue(fouler).gridPosition).toEqual({ x: 10, y: 5 });
  });

  it("re-rolls only a 1", async () => {
    const game = new HeadlessGame({ scenario: goblins, seed: 1 });
    const { fouler, argueRolls } = await foulWith(game, 1, [3]);

    expect(argueRolls).toEqual([3]);
    expect(playerBoxOf(fixtureValue(fouler))).toBe("sent-off");
  });

  it("re-rolls once per game, even across a save", async () => {
    const game = new HeadlessGame({ scenario: goblins, seed: 1 });
    await foulWith(game, 1, [1, 2]);

    await game.execute({ type: "end-turn" });
    expect(game.snapshot().activeTeamId).toBe("team1");
    const resumed = new HeadlessGame({ matchSave: game.matchSave() });

    const { fouler, argueRolls } = await foulWith(resumed, 2, [1]);

    expect(argueRolls).toEqual([1]);
    expect(playerBoxOf(fixtureValue(fouler))).toBe("sent-off");
  });

  it("is not a Human team's", async () => {
    const game = new HeadlessGame({ scenario, seed: 1 });
    const { argueRolls } = await foulWith(game, 0, [1]);

    expect(argueRolls).toEqual([1]);
  });
});

async function foulWith(
  game: HeadlessGame,
  playerIndex: number,
  argue: number[]
) {
  forceDice(game.ctx.rng, [1, 1, ...argue]);
  const fouler = game.ctx.teams[0].players[playerIndex];
  const spotted = await declareFoul(game, fixtureValue(fouler).id, { x: 11, y: 5 });
  const response = await argueTheCall(game, spotted);
  const argueRolls = diceRollTotals(response.events, (rollType) =>
    rollType.startsWith("Argue the Call")
  );
  return { fouler, response, argueRolls };
}
