import { z } from "zod";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import { type Scenario } from "../../src/types/Scenario";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import type { CommandResponse } from "../../src/headless/protocol";
import { CatchOperation } from "../../src/game/operations/CatchOperation";
import { GameEventNames } from "../../src/types/events";

const BOUNCE_CATCH_SEED = 7;
const THROW_IN_CATCH_SEED = 19;

const scenario: Scenario = {
  id: "bounce-catch",
  name: "Pick-up bounces onto a team-mate",
  description: "team1 steps onto a loose ball ringed by team-mates",
  setup: {
    team1Placements: [
      { playerIndex: 0, x: 9, y: 5 },
      { playerIndex: 1, x: 9, y: 4 },
      { playerIndex: 2, x: 9, y: 6 },
      { playerIndex: 3, x: 10, y: 4 },
      { playerIndex: 4, x: 10, y: 6 },
      { playerIndex: 5, x: 11, y: 4 },
      { playerIndex: 6, x: 11, y: 5 },
    ],
    team2Placements: [{ playerIndex: 0, x: 18, y: 9 }],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
    ballPosition: { x: 10, y: 5 },
  },
};

const sideline: Scenario = {
  ...scenario,
  id: "throw-in-catch",
  setup: {
    ...scenario.setup,
    team1Placements: [
      { playerIndex: 0, x: 9, y: 1 },
      { playerIndex: 1, x: 8, y: 6 },
      { playerIndex: 2, x: 10, y: 6 },
      { playerIndex: 3, x: 12, y: 6 },
      { playerIndex: 4, x: 9, y: 8 },
      { playerIndex: 5, x: 11, y: 8 },
      { playerIndex: 6, x: 10, y: 4 },
    ],
    ballPosition: { x: 10, y: 0 },
  },
};

async function rollsAfterMove(
  scenario: Scenario,
  seed: number,
  to: { x: number; y: number }
): Promise<string[]> {
  const game = new HeadlessGame({ scenario, seed });
  const moverId = fixtureValue(game.ctx.teams[0].players[0]).id;
  await game.execute({
    type: "declare-action",
    playerId: moverId,
    action: "move",
  });
  let response: CommandResponse = await game.execute({
    type: "move",
    playerId: moverId,
    path: [to],
  });
  const events = [...response.events];
  while (response.pendingDecision?.type === "reroll") {
    response = await game.execute({ type: "use-reroll", accept: false });
    events.push(...response.events);
  }
  return events
    .filter((e) => e.name === GameEventNames.DiceRoll)
    .map(
      (e) => z.object({ description: z.string() }).parse(e.data).description
    );
}

describe("catching a bounced ball", () => {
  it("takes the -1 after a bounce", async () => {
    expect(
      await rollsAfterMove(scenario, BOUNCE_CATCH_SEED, { x: 10, y: 5 })
    ).toEqual([
      "Pickup (Human Lineman #1): 1, needs 3+",
      "Bounce Direction: 1",
      "Catch (Human Lineman #2): 6, needs 4+",
    ]);
  });

  it("takes the -1 when the ball was Thrown-in", async () => {
    expect(
      await rollsAfterMove(sideline, THROW_IN_CATCH_SEED, { x: 10, y: 0 })
    ).toEqual([
      "Pickup (Human Lineman #1): 1, needs 3+",
      "Bounce Direction: 3",
      "Throw-in Direction: 3",
      "Throw-in Distance: 5",
      "Catch (Human Lineman #3): 6, needs 4+",
    ]);
  });

  it("takes no -1 from a pass", async () => {
    const game = new HeadlessGame({ scenario, seed: 1 });
    const catcher = game.ctx.teams[0].players[1];
    game.ctx.gameService.placeBall(0, { x: 9, y: 4 });
    const rolls: string[] = [];
    game.ctx.eventBus.on(GameEventNames.DiceRoll, (roll) => {
      rolls.push(roll.description);
    });
    await game.ctx.gameService
      .getFlowContext()
      .flowManager.runToRest(
        new CatchOperation(fixtureValue(catcher).id, { origin: "pass" })
      );

    expect(rolls.find((d) => d.startsWith("Catch"))).toMatch(/needs 3\+$/);
  });
});
