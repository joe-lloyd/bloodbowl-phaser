import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import { type Scenario } from "../../src/types/Scenario";

const cascadeScenario: Scenario = {
  id: "turnover-cascade",
  name: "Turnover cascade",
  description: "failed pickup bouncing into failed catches",
  setup: {
    team1Placements: [
      { playerIndex: 0, x: 4, y: 5 },
      { playerIndex: 1, x: 4, y: 4 },
      { playerIndex: 2, x: 5, y: 4 },
      { playerIndex: 3, x: 6, y: 4 },
      { playerIndex: 4, x: 4, y: 6 },
      { playerIndex: 5, x: 5, y: 6 },
      { playerIndex: 6, x: 6, y: 6 },
    ],
    team2Placements: [{ playerIndex: 0, x: 16, y: 5 }],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
    ballPosition: { x: 5, y: 5 },
  },
};

const BOUNCE_CHAIN_SEED = 8;
const PLAIN_PICKUP_FAILS_SEED = 7;

type Events = { name: string; data?: unknown }[];

function eventNames(events: Events): string[] {
  return events.map((e) => e.name);
}

function pickupFailed(events: Events): boolean {
  return events.some(
    (e) =>
      e.name === GameEventNames.BallPickup &&
      !z.object({ success: z.boolean() }).parse(e.data).success
  );
}

function catchFailedIndexes(events: Events): number[] {
  return events.flatMap((e, index) =>
    e.name === GameEventNames.UI_Notification && e.data === "Catch Failed!"
      ? [index]
      : []
  );
}

describe("turnover resolution", () => {
  it("a bounce chain after a failed pickup causes exactly one turnover", async () => {
    const game = new HeadlessGame({
      scenario: cascadeScenario,
      seed: BOUNCE_CHAIN_SEED,
    });
    const [team1, team2] = game.snapshot().teams;
    const mover = fixtureValue(team1).players[0];

    await game.execute({
      type: "declare-action",
      playerId: fixtureValue(mover).id,
      action: "move",
    });
    const moved = await game.execute({
      type: "move",
      playerId: fixtureValue(mover).id,
      path: [
        { x: 5, y: 5 },
        { x: 6, y: 5 },
      ],
    });

    const notifications = moved.events
      .filter((e) => e.name === GameEventNames.UI_Notification)
      .map((e) => z.string().parse(e.data));
    expect(moved.ok).toBe(true);
    expect(pickupFailed(moved.events)).toBe(true);
    expect(notifications).toEqual(
      expect.arrayContaining(["Ball hits player!", "Catch Failed!"])
    );

    const names = eventNames(moved.events);
    expect(names.filter((n) => n === GameEventNames.Turnover)).toHaveLength(1);
    expect(names.filter((n) => n === GameEventNames.TurnStarted)).toHaveLength(
      1
    );
    expect(moved.snapshot.activeTeamId).toBe(fixtureValue(team2).id);
    expect(names.indexOf(GameEventNames.TurnStarted)).toBeGreaterThan(
      Math.max(...catchFailedIndexes(moved.events))
    );

    const moverAfter = fixtureValue(
      fixtureValue(moved.snapshot.teams[0]).players.find(
        (p) => p.id === fixtureValue(mover).id
      )
    );
    expect(moverAfter.position).toEqual({ x: 5, y: 5 });
  });

  it("a failed pickup ends the turn once, and a manual end-turn does not switch it again", async () => {
    const game = new HeadlessGame({
      scenario: cascadeScenario,
      seed: PLAIN_PICKUP_FAILS_SEED,
    });
    const [team1, team2] = game.snapshot().teams;
    const mover = fixtureValue(team1).players[0];

    await game.execute({
      type: "declare-action",
      playerId: fixtureValue(mover).id,
      action: "move",
    });
    const moved = await game.execute({
      type: "move",
      playerId: fixtureValue(mover).id,
      path: [{ x: 5, y: 5 }],
    });

    const names = eventNames(moved.events);
    expect(pickupFailed(moved.events)).toBe(true);
    expect(names.filter((n) => n === GameEventNames.Turnover)).toHaveLength(1);
    expect(names.filter((n) => n === GameEventNames.TurnStarted)).toHaveLength(
      1
    );
    expect(moved.snapshot.activeTeamId).toBe(fixtureValue(team2).id);

    const ended = await game.execute({ type: "end-turn" });
    expect(ended.snapshot.activeTeamId).toBe(fixtureValue(team1).id);
  });
});
