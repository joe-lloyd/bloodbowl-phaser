import { afterEach, describe, expect, it, vi } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { takeOnlyTouchback } from "../../src/game/controllers/interaction/onlyTouchback";
import { FORCED_CHOICE_MS } from "../../src/game/presentation/forcedChoice";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { type Scenario } from "../../src/types/Scenario";
import { forceDice } from "../utils/test-helpers";

const KICK_OFF_THE_PITCH = [5, 3, 5, 1, 1, 1];

function receivers(count: number): Scenario {
  return {
    id: "only-touchback",
    name: "Only touchback",
    description: "team 1 kicks out of bounds to a short-handed team 2",
    setup: {
      team1Placements: Array.from({ length: 7 }, (_, playerIndex) => ({ playerIndex, x: 5, y: playerIndex + 4 })),
      team2Placements: Array.from({ length: count }, (_, playerIndex) => ({ playerIndex, x: 14, y: playerIndex + 4 })),
      activeTeam: "team1",
      phase: GamePhase.KICKOFF,
      subPhase: SubPhase.ROLL_KICKOFF,
    },
  };
}

async function touchbackTo(count: number) {
  const game = new HeadlessGame({ scenario: receivers(count), seed: 1 });
  forceDice(game.ctx.rng, KICK_OFF_THE_PITCH);
  const kicker = fixtureValue(game.ctx.teams[0].players[0]);
  const kicked = await game.execute({ type: "kick-ball", playerId: kicker.id, x: 10, y: 0 });
  return { game, pending: kicked.pendingDecision };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("a touchback on the coach's own screen", () => {
  it.each([
    { name: "goes to the one standing receiver after a second", count: 1, stillAsked: false, ball: { x: 14, y: 4 } },
    { name: "is left to the coach when two receivers stand", count: 2, stillAsked: true, ball: null },
  ])("$name", async ({ count, stillAsked, ball }) => {
    const { game, pending } = await touchbackTo(count);
    expect(pending).toEqual({ type: "touchback", teamId: "team2" });

    vi.useFakeTimers();
    takeOnlyTouchback(game.ctx.gameService, "team2");
    vi.advanceTimersByTime(FORCED_CHOICE_MS - 1);
    expect(game.ctx.gameService.isTouchbackPending()).toBe(true);
    vi.advanceTimersByTime(1);

    expect(game.ctx.gameService.isTouchbackPending()).toBe(stillAsked);
    expect(game.snapshot().ballPosition).toEqual(ball);
  });
});
