import { fixtureValue } from "../../src/testing/fixtureValue";
import { describe, expect, it } from "vitest";
import { HeadlessGame } from "../../src/headless/HeadlessGame";
import type { CommandResponse } from "../../src/headless/protocol";
import { GamePhase, SubPhase } from "../../src/types/GameState";
import { SkillType } from "../../src/types/Skills";
import { PlayerStatus, type Player } from "../../src/types/Player";
import { forceDice } from "../utils/test-helpers";
import { declareAndMove } from "../utils/headless-moves";

function expectSteadyFootingHeld(
  dived: CommandResponse,
  players: { diver: Player | undefined; mover: Player | undefined },
  moverSquare: { x: number; y: number }
) {
  expect(dived.pendingDecision).toMatchObject({
    type: "reroll",
    rollKind: "steady-footing",
  });
  expect(fixtureValue(players.diver).gridPosition).toEqual({ x: 5, y: 5 });
  expect(fixtureValue(players.mover).gridPosition).toEqual(moverSquare);
}

describe("Diving Tackle", () => {
  it("never leaves the diver and the dodger on one square", async () => {
    const game = new HeadlessGame({
      scenario: {
        id: "diving-tackle-square",
        name: "Diving Tackle square",
        description: "A dodge brought down by Diving Tackle",
        setup: {
          team1Placements: [
            { playerIndex: 0, x: 5, y: 5, skills: [SkillType.STEADY_FOOTING] },
            { playerIndex: 1, x: 2, y: 2 },
          ],
          team2Placements: [
            { playerIndex: 0, x: 6, y: 6, skills: [SkillType.DIVING_TACKLE] },
          ],
          activeTeam: "team1",
          phase: GamePhase.PLAY,
          subPhase: SubPhase.TURN_RECEIVING,
        },
      },
      seed: 1,
    });
    game.ctx.teams[0].rerolls = 1;
    const dodger = game.ctx.teams[0].players[0];
    const diver = game.ctx.teams[1].players[0];

    forceDice(game.ctx.rng, [4, 1]);

    const dodged = await declareAndMove(game, fixtureValue(dodger).id, [
      { x: 4, y: 4 },
    ]);
    expect(dodged.pendingDecision?.type).toBe("reaction");
    const dived = await game.execute({ type: "use-reaction", accept: true });

    expectSteadyFootingHeld(dived, { diver, mover: dodger }, { x: 4, y: 4 });
  });

  it("never leaves the diver and a jumper on one square", async () => {
    const game = new HeadlessGame({
      scenario: {
        id: "diving-tackle-jump-square",
        name: "Diving Tackle jump square",
        description: "A Jump brought down by Diving Tackle",
        setup: {
          team1Placements: [
            { playerIndex: 0, x: 5, y: 5, skills: [SkillType.STEADY_FOOTING] },
            { playerIndex: 1, x: 2, y: 2 },
          ],
          team2Placements: [
            { playerIndex: 0, x: 4, y: 6, skills: [SkillType.DIVING_TACKLE] },
            { playerIndex: 1, x: 6, y: 5, status: PlayerStatus.PRONE },
          ],
          activeTeam: "team1",
          phase: GamePhase.PLAY,
          subPhase: SubPhase.TURN_RECEIVING,
        },
      },
      seed: 1,
    });
    game.ctx.teams[0].rerolls = 1;
    const jumper = game.ctx.teams[0].players[0];
    const diver = game.ctx.teams[1].players[0];

    forceDice(game.ctx.rng, [5, 1]);

    await game.execute({
      type: "declare-action",
      playerId: fixtureValue(jumper).id,
      action: "move",
    });
    const jumped = await game.execute({
      type: "jump",
      playerId: fixtureValue(jumper).id,
      x: 7,
      y: 5,
    });
    expect(jumped.pendingDecision?.type).toBe("reaction");
    const dived = await game.execute({ type: "use-reaction", accept: true });

    expectSteadyFootingHeld(dived, { diver, mover: jumper }, { x: 7, y: 5 });
  });
});
