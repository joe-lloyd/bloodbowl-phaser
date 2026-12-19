import { describe, expect, it, vi } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../src/headless/protocol";
import { createComputerCoach } from "../../src/network/computerCoach";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { GameEventNames } from "../../src/types/events";
import type { Scenario } from "../../src/types/Scenario";

const scenario: Scenario = {
  id: "computer-whole-route",
  name: "Computer runs in to score",
  description: "",
  setup: {
    team1Placements: [{ playerIndex: 0, x: 14, y: 5, hasBall: true, stats: { MA: 6 } }],
    team2Placements: [{ playerIndex: 0, x: 3, y: 2 }],
    activeTeam: "team1",
    phase: GamePhase.PLAY,
    subPhase: SubPhase.TURN_RECEIVING,
  },
};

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
      mayAct: () => !scored && game.ctx.gameService.getActiveTeamId() === team.id,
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
    expect(moves[0]).toMatchObject({ playerId: carrier.id, path: expect.any(Array) as unknown });
    const path = moves[0]?.type === "move" ? moves[0].path : [];
    expect(path).toHaveLength(5);
    expect(path.at(-1)?.x).toBe(19);
  });
});
