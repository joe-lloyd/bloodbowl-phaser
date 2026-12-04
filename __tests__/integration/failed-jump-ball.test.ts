import { describe, expect, it, vi } from "vitest";
import { GameEventNames, type AllEvents } from "../../src/types/events";
import { PlayerStatus } from "../../src/types/Player";
import { forceDice } from "../utils/test-helpers";
import { board } from "../utils/interaction-board";

type Moved = AllEvents[typeof GameEventNames.PlayerMoved];

describe("a ball carrier who fails a Jump", () => {
  it("takes the ball along the hop before it falls", async () => {
    const { game, controller, act } = board(
      [{ playerIndex: 0, x: 10, y: 5, hasBall: true, stats: { AG: 5 } }],
      [{ playerIndex: 0, x: 11, y: 5, status: PlayerStatus.PRONE }]
    );
    game.ctx.teams[0].rerolls = 0;
    const moved: Moved[] = [];
    game.ctx.eventBus.on(GameEventNames.PlayerMoved, (event) => {
      moved.push(event);
    });
    forceDice(game.ctx.rng, [2, 1, 1, 1, 1, 1, 1]);
    act(0, "move");
    game.ctx.eventBus.emit(GameEventNames.UI_StepSelected, { stepId: "jump" });
    await controller.onSquareClicked(12, 5);
    game.ctx.eventBus.emit(GameEventNames.UI_GoMovePlan, undefined);
    await vi.waitFor(() => {
      expect(moved.find((event) => event.jumped)).toMatchObject({
        to: { x: 12, y: 5 },
        ballFrom: { x: 10, y: 5 },
        ballPath: [{ x: 10, y: 5 }, { x: 12, y: 5 }],
      });
    });
  });
});
