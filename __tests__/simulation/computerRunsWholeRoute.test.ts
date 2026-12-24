import { z } from "zod";
import { describe, expect, it, vi } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../src/headless/protocol";
import { createComputerCoach } from "../../src/network/computerCoach";
import { plannerCoach } from "../../src/simulation/ai/planner";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createCoachRng } from "../../src/simulation/rng";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import type { Scenario } from "../../src/types/Scenario";

const scenarioWith = (MA: number): Scenario => ({
  id: "computer-whole-route",
  name: "Computer runs in to score",
  description: "",
  setup: {
    team1Placements: [{ playerIndex: 0, x: 14, y: 5, hasBall: true, stats: { MA } }],
    team2Placements: [{ playerIndex: 0, x: 3, y: 2 }],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
  },
});
const scenario = scenarioWith(6);

describe("the computer coach moves a whole planned route at once", () => {
  it("runs the carrier into the End Zone with one move command", async () => {
    const game = new HeadlessGame({ scenario, seed: 1 });
    const team = fixtureValue(game.ctx.teams[0]);
    const carrier = fixtureValue(team.players[0]);
    let scored = false;
    game.ctx.eventBus.on(GameEventNames.Touchdown, () => {
      scored = true;
    });
    const sent: HeadlessCommand[] = [];
    const coach = createComputerCoach({
      game,
      eventBus: game.ctx.eventBus,
      computerTeamId: team.id,
      mayAct: () => !scored,
      run: (command) => {
        sent.push(command);
        return game.execute(command);
      },
      pace: 0,
      seed: 1,
    });

    coach.start();
    await vi.waitFor(() => {
      expect(scored).toBe(true);
    }, { timeout: 10_000 });
    coach.close();

    const moves = sent.filter((command) => command.type === "move");
    expect(moves).toHaveLength(1);
    const move = z
      .object({ playerId: z.string(), path: z.array(z.object({ x: z.number() })) })
      .parse(moves[0]);
    expect(move.playerId).toBe(carrier.id);
    expect(move.path.map(({ x }) => x)).toEqual([15, 16, 17, 18, 19]);
  });
});

describe("the look-ahead walks several squares at once", () => {
  it.each([
    ["the whole run on open pitch", 6, [15, 16, 17, 18, 19]],
    ["only the squares before the first rush", 3, [15, 16, 17]],
  ])("joins %s", async (_, MA, joined) => {
    const game = new HeadlessGame({ scenario: scenarioWith(MA), seed: 1 });
    const choose = async () => {
      const point = await enumerateDecision(game, null);
      const choice = await plannerCoach.choose({ game, snapshot: game.snapshot(), point, rng: createCoachRng(1) });
      return { choice, command: fixtureValue(point.candidates[choice.index]).commands[0] };
    };
    const { command } = await choose();
    await game.execute(command);
    const { choice } = await choose();

    expect(command.type).toBe("declare-action");
    expect(choice.openPath?.map(({ x }) => x)).toEqual(joined);
  });
});
