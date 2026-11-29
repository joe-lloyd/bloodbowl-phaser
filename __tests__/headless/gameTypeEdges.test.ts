import { describe, expect, it } from "vitest";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import { fixtureValue } from "../../src/testing/fixtureValue";
import {
  POW,
  PUSH,
  SEWER,
  type Pitch,
  forceDice,
  pitchGame,
} from "../utils/pitchGame";

const STRAIGHT = 3;
const FANATIC = { playerIndex: 0, skills: [SkillType.BALL_AND_CHAIN] };

async function lurch(
  pitch: Pitch,
  toward: { x: number; y: number },
  dice: number[]
) {
  const { game, rolls } = pitchGame(pitch);
  const fanatic = fixtureValue(game.ctx.teams[0].players[0]);
  forceDice(game.ctx.rng, dice);
  await game.execute({
    type: "declare-action",
    playerId: fanatic.id,
    action: "ballAndChain",
  });
  const response = await game.execute({
    type: "ball-and-chain",
    playerId: fanatic.id,
    ...toward,
  });
  const state = game.ctx.gameService.getState();
  return { game, rolls, fanatic, response, state };
}

describe("GB-M8 a downed player pushed into a sewer pit", () => {
  it("is standing in the pit after a Fanatic pushes them in", async () => {
    const { game } = await lurch(
      {
        format: SEWER,
        team1: [{ ...FANATIC, x: 11, y: 4 }],
        team2: [{ playerIndex: 0, x: 10, y: 4, status: PlayerStatus.PRONE }],
      },
      { x: -1, y: 0 },
      [STRAIGHT]
    );
    await game.execute({ type: "choose-push-direction", x: 9, y: 4 });
    const pushed = fixtureValue(game.ctx.teams[1].players[0]);

    expect(pushed.sewerPit).toEqual({ x: 9, y: 4 });
    expect(pushed.status).toBe(PlayerStatus.ACTIVE);
  });

  it("is standing in the pit after a POW! pushes them in", async () => {
    const { game } = pitchGame({
      format: SEWER,
      team1: [{ playerIndex: 0, x: 11, y: 4 }],
      team2: [{ playerIndex: 0, x: 10, y: 4 }],
    });
    const attacker = fixtureValue(game.ctx.teams[0].players[0]);
    const defender = fixtureValue(game.ctx.teams[1].players[0]);
    forceDice(game.ctx.rng, [POW, POW]);
    await game.execute({
      type: "declare-action",
      playerId: attacker.id,
      action: "block",
    });
    await game.execute({
      type: "block",
      attackerId: attacker.id,
      defenderId: defender.id,
    });
    await game.execute({ type: "choose-block-result", index: 0 });
    await game.execute({ type: "choose-push-direction", x: 9, y: 4 });

    expect(defender.sewerPit).toEqual({ x: 9, y: 4 });
    expect(defender.status).toBe(PlayerStatus.ACTIVE);
  });

  it("is standing in the pit after a chain push moves them in", async () => {
    const { game } = pitchGame({
      format: SEWER,
      team1: [{ playerIndex: 0, x: 12, y: 4 }],
      team2: [
        { playerIndex: 0, x: 11, y: 4 },
        { playerIndex: 1, x: 10, y: 4, status: PlayerStatus.PRONE },
        { playerIndex: 2, x: 10, y: 3 },
        { playerIndex: 3, x: 10, y: 5 },
      ],
    });
    const attacker = fixtureValue(game.ctx.teams[0].players[0]);
    const defender = fixtureValue(game.ctx.teams[1].players[0]);
    const lying = fixtureValue(game.ctx.teams[1].players[1]);
    forceDice(game.ctx.rng, [PUSH, PUSH]);
    await game.execute({
      type: "declare-action",
      playerId: attacker.id,
      action: "block",
    });
    await game.execute({
      type: "block",
      attackerId: attacker.id,
      defenderId: defender.id,
    });
    await game.execute({ type: "choose-block-result", index: 0 });
    await game.execute({ type: "choose-push-direction", x: 10, y: 4 });
    await game.execute({ type: "choose-push-direction", x: 9, y: 4 });

    expect(lying.sewerPit).toEqual({ x: 9, y: 4 });
    expect(lying.status).toBe(PlayerStatus.ACTIVE);
  });
});
