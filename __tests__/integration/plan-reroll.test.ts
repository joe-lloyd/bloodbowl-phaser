import { describe, expect, it, vi } from "vitest";
import { GameEventNames } from "../../src/types/events";
import { SkillType } from "../../src/types/Skills";
import { forceDice } from "../utils/test-helpers";
import { commandBoard } from "../utils/interaction-board";

async function planHandoff(dice: number[]) {
  const match = commandBoard(
    [
      { playerIndex: 0, x: 8, y: 5, hasBall: true, skills: [SkillType.DODGE] },
      { playerIndex: 1, x: 12, y: 5 },
    ],
    [{ playerIndex: 0, x: 7, y: 5 }]
  );
  const { act, controller, game } = match;
  forceDice(game.ctx.rng, dice);
  const dodges: { markerId: string; failed: boolean }[] = [];
  game.ctx.eventBus.on(GameEventNames.PlayerMoved, ({ dodge }) => {
    if (dodge) dodges.push(dodge);
  });
  const carrier = act(0, "handoff");
  await controller.onSquareClicked(9, 5);
  await controller.onSquareClicked(11, 5);
  await controller.onSquareClicked(12, 5);
  const go = () => {
    game.ctx.eventBus.emit(GameEventNames.UI_GoMovePlan, undefined);
  };
  go();
  return { ...match, carrier, go, dodges, markerId: game.ctx.teams[1].players[0]?.id };
}

describe("planned movement across command decisions", () => {
  it("plays through a clean Dodge and hands off without another Go", async () => {
    const { game, carrier, dodges, markerId } = await planHandoff([6, 6]);
    await vi.waitFor(() => {
      expect(game.ctx.gameService.getState().balls[0].at).toEqual({ x: 12, y: 5 });
    });
    expect(carrier.gridPosition).toEqual({ x: 11, y: 5 });
    expect(dodges).toEqual([{ markerId, failed: false }]);
  });

  it("keeps the unwalked squares and hand-off after a successful Dodge re-roll", async () => {
    const { game, controller, seen, carrier, go, dodges, markerId } = await planHandoff([1, 6, 6]);
    await vi.waitFor(() => {
      expect(game.pendingDecision()).toMatchObject({ type: "reroll", rollKind: "dodge" });
    });
    controller.gameService.answerReroll(true, "skill");
    await vi.waitFor(() => {
      expect(carrier.gridPosition).toEqual({ x: 9, y: 5 });
    });
    await vi.waitFor(() => {
      expect(seen.plan?.squares).toBe(2);
    });
    expect(seen.plan?.stages.map((s) => s.label)).toEqual(["Move 2 squares", expect.stringContaining("Hand-off")]);
    go();
    await vi.waitFor(() => {
      expect(game.ctx.gameService.getState().balls[0].at).toEqual({ x: 12, y: 5 });
    });
    expect(game.ctx.gameService.getMovementUsed(carrier.id)).toBe(3);
    expect(dodges).toEqual([{ markerId, failed: false }]);
  });

  it("drops the plan on a failed re-roll and turnover", async () => {
    const { game, controller, seen, carrier, dodges, markerId } = await planHandoff([1, 1, 2, 2, 2]);
    await vi.waitFor(() => {
      expect(game.pendingDecision()).toMatchObject({ type: "reroll" });
    });
    controller.gameService.answerReroll(true, "skill");
    await vi.waitFor(() => {
      expect(game.ctx.gameService.getActiveTeamId()).toBe(game.ctx.teams[1].id);
    });
    expect(carrier.gridPosition).toEqual({ x: 9, y: 5 });
    expect(seen.plan).toBeNull();
    expect(dodges).toEqual([{ markerId, failed: true }]);
  });
});
