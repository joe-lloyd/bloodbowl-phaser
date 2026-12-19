import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { HeadlessCommand } from "../../src/headless/protocol";
import type { ActionType } from "../../src/types/events";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { forceDice } from "../utils/test-helpers";

function distractedOgre() {
  const game = new HeadlessGame({
    seed: 1,
    scenario: {
      id: "activation-over",
      name: "Activation over",
      description: "A Bone Head player who failed the roll",
      setup: {
        team1Placements: [
          { playerIndex: 0, x: 10, y: 5, skills: [SkillType.BONE_HEAD], hasBall: true },
          { playerIndex: 1, x: 10, y: 6 },
          { playerIndex: 2, x: 3, y: 7 },
        ],
        team2Placements: [{ playerIndex: 0, x: 20, y: 9 }],
        activeTeam: "team1",
        phase: GamePhase.PLAY,
        subPhase: SubPhase.TURN_RECEIVING,
      },
    },
  });
  fixtureValue(game.ctx.teams[0]).rerolls = 0;
  forceDice(game.ctx.rng, [1]);
  return { game, ogre: fixtureValue(game.ctx.teams[0].players[0]), mate: fixtureValue(game.ctx.teams[0].players[1]) };
}

describe("a player whose activation is over", () => {
  it.each<[ActionType, (ogreId: string, mateId: string) => HeadlessCommand]>([
    ["move", (ogreId) => ({ type: "move", playerId: ogreId, path: [{ x: 11, y: 5 }, { x: 12, y: 5 }] })],
    ["handoff", (ogreId, mateId) => ({ type: "handoff", playerId: ogreId, targetId: mateId })],
  ])("cannot carry out the %s after failing Bone Head", async (action, command) => {
    const { game, ogre, mate } = distractedOgre();
    await game.execute({ type: "declare-action", playerId: ogre.id, action });

    const response = await game.execute(command(ogre.id, mate.id));

    expect(response.ok).toBe(false);
    expect(ogre.gridPosition).toEqual({ x: 10, y: 5 });
    expect(game.ctx.gameService.getState().balls[0].at).toEqual({ x: 10, y: 5 });
  });
});
