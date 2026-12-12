import { describe, expect, it } from "vitest";
import { freshSpend } from "../../src/game/rules/turnSpend";
import { enumerateDecision } from "../../src/simulation/candidates";
import { createPlannerCoach } from "../../src/simulation/ai/planner";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType as S } from "../../src/types/Skills";
import { chooseAndExecute } from "./every-option/harness";
import { at, board, ourId, theirId } from "./every-option/setup";

function proneBlocker(seed: number, skills: S[]) {
  return board(
    {
      team1Placements: [
        at(0, [10, 5], {
          stats: { ST: 4, AG: 4 },
          status: PlayerStatus.PRONE,
          skills,
        }),
        at(1, [1, 1]),
      ],
      team2Placements: [
        at(0, [11, 5], { stats: { ST: 2 }, skills: [], hasBall: true }),
      ],
    },
    seed
  );
}

const offeredBlock = async (skills: S[]) => {
  const game = proneBlocker(1, skills);
  const point = await enumerateDecision(game, null);
  return point.candidates.some(({ commands }) => {
    const [command] = commands;
    return command.type === "declare-action" && command.action === "block";
  });
};

describe("Jump Up from prone", () => {
  it("offers a block only with the skill", async () => {
    expect(await offeredBlock([])).toBe(false);
    expect(await offeredBlock([S.JUMP_UP])).toBe(true);
  });

  it("uses Jump Up to block the carrier after the Blitz is spent", async () => {
    const game = proneBlocker(1, [S.BLOCK, S.JUMP_UP]);
    const coach = createPlannerCoach();
    const id = ourId(game, 0);
    const state = game.ctx.gameService.getState();
    state.turn.activatedPlayerIds.add(ourId(game, 1));
    state.turn.spend = { ...freshSpend(), blitzed: [game.ctx.teams[1].id] };
    const next = async () => {
      const point = await enumerateDecision(game, null);
      const { command, response } = await chooseAndExecute(game, coach, point);
      expect(response.ok).toBe(true);
      return command;
    };
    expect(await next()).toMatchObject({
      type: "declare-action",
      playerId: id,
      action: "block",
    });
    expect(await next()).toMatchObject({ type: "stand-up", playerId: id });
    expect(await next()).toMatchObject({
      type: "block",
      attackerId: id,
      defenderId: theirId(game, 0),
    });
  });

  it.each([
    { seed: 1, status: PlayerStatus.ACTIVE, spent: false },
    { seed: 7, status: PlayerStatus.PRONE, spent: true },
  ])(
    "standing to block leaves the Blitz available, seed $seed",
    async ({ seed, status, spent }) => {
      const game = proneBlocker(seed, [S.BLOCK, S.JUMP_UP]);
      const id = ourId(game, 0);
      const declaration = await game.execute({
        type: "declare-action",
        playerId: id,
        action: "block",
      });
      expect(declaration.ok).toBe(true);
      const point = await enumerateDecision(game, null);
      const { command, response } = await chooseAndExecute(
        game,
        createPlannerCoach(),
        point
      );
      expect(command).toMatchObject({ type: "stand-up", playerId: id });
      expect(response.ok).toBe(true);
      const gs = game.ctx.gameService;
      expect(gs.getState().turn.spend.blitzed).toEqual([]);
      expect(gs.getPlayerById(id)?.status).toBe(status);
      expect(gs.hasPlayerActed(id)).toBe(spent);
      expect(gs.getState().activeTeamId).toBe(game.ctx.teams[0].id);
    }
  );
});
