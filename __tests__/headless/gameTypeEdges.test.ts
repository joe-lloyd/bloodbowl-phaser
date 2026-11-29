import { describe, expect, it } from "vitest";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import { fixtureValue } from "../../src/testing/fixtureValue";
import {
  BEACH,
  MARKET,
  POW,
  PUSH,
  SEWER,
  STREET,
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

describe("a Ball & Chain lurch that would leave open ground", () => {
  it.each([
    { edge: "GB-M16 a market stall", format: MARKET, at: { x: 10, y: 4 }, toward: { x: -1, y: 0 } },
    { edge: "GB-M16 a sewer pit", format: SEWER, at: { x: 10, y: 4 }, toward: { x: -1, y: 0 } },
    { edge: "SB-M15 a walled sideline", format: STREET, at: { x: 10, y: 0 }, toward: { x: 0, y: -1 } },
  ])("stops at $edge with the square spent", async ({ format, at, toward }) => {
    const { game, fanatic, rolls, state } = await lurch(
      { format, team1: [{ ...FANATIC, ...at }] },
      toward,
      [STRAIGHT]
    );

    expect(rolls).toEqual(["Ball & Chain Deviation 3"]);
    expect(fanatic.gridPosition).toEqual(at);
    expect(fanatic.sewerPit).toBeUndefined();
    expect(fanatic.status).toBe(PlayerStatus.ACTIVE);
    expect(game.ctx.gameService.getMovementUsed(fanatic.id)).toBe(1);
    expect(state.activeTeamId).toBe("team1");
    expect(state.activePlayer?.id).toBe(fanatic.id);
  });

  it("still goes into the crowd over a Street Bowl end line", async () => {
    const { fanatic, state } = await lurch(
      { format: STREET, team1: [{ ...FANATIC, x: 0, y: 3 }] },
      { x: -1, y: 0 },
      [STRAIGHT]
    );

    expect(fanatic.gridPosition).toBeUndefined();
    expect(state.activeTeamId).toBe("team2");
  });
});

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

describe("BB-M7 a Dump-Off that scatters off the sand", () => {
  it("is thrown back in from the last square it crossed", async () => {
    const { game, rolls } = pitchGame({
      format: BEACH,
      team1: [{ playerIndex: 0, x: 8, y: 2 }],
      team2: [
        { playerIndex: 0, x: 9, y: 1, skills: [SkillType.DUMP_OFF], hasBall: true },
      ],
    });
    const attacker = fixtureValue(game.ctx.teams[0].players[0]);
    const runner = fixtureValue(game.ctx.teams[1].players[0]);
    forceDice(game.ctx.rng, [3, 2, 2, 2, 4, 2]);
    await game.execute({
      type: "declare-action",
      playerId: attacker.id,
      action: "block",
    });
    await game.execute({
      type: "block",
      attackerId: attacker.id,
      defenderId: runner.id,
    });
    await game.execute({ type: "use-reaction", accept: true });

    expect(rolls).toContain("Throw-in Direction 4");
    expect(game.ctx.gameService.getState().balls[0].at).toEqual({ x: 8, y: 1 });
  });
});
