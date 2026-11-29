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

describe("a Ball & Chain lurch into a wall", () => {
  it("GB-M16 stays out of a market stall and rolls as if pushed into it", async () => {
    const { fanatic, rolls, state } = await lurch(
      { format: MARKET, team1: [{ ...FANATIC, x: 10, y: 4 }] },
      { x: -1, y: 0 },
      [STRAIGHT, 3]
    );

    expect(rolls).toContain("Ball & Chain into the Wall 3");
    expect(fanatic.gridPosition).toEqual({ x: 10, y: 4 });
    expect(fanatic.status).toBe(PlayerStatus.ACTIVE);
    expect(state.activeTeamId).toBe("team1");
  });

  it("falls over against the stall on 4+, which is a Turnover", async () => {
    const { fanatic, rolls, state } = await lurch(
      { format: MARKET, team1: [{ ...FANATIC, x: 10, y: 4 }] },
      { x: -1, y: 0 },
      [STRAIGHT, 4, 1, 1]
    );

    expect(rolls).toContain("Ball & Chain into the Wall 4");
    expect(fanatic.status).toBe(PlayerStatus.KO);
    expect(fanatic.gridPosition).toBeUndefined();
    expect(state.activeTeamId).toBe("team2");
  });

  it("SB-M15 stays on a walled street instead of leaving through the sideline", async () => {
    const { fanatic, rolls } = await lurch(
      { format: STREET, team1: [{ ...FANATIC, x: 10, y: 0 }] },
      { x: 0, y: -1 },
      [STRAIGHT, 3]
    );

    expect(rolls).toContain("Ball & Chain into the Wall 3");
    expect(fanatic.gridPosition).toEqual({ x: 10, y: 0 });
    expect(fanatic.status).toBe(PlayerStatus.ACTIVE);
  });
});

describe("GB-M16 a Ball & Chain lurch into a sewer pit", () => {
  it("drops the Fanatic into the pit, which is a Turnover", async () => {
    const { fanatic, state } = await lurch(
      { format: SEWER, team1: [{ ...FANATIC, x: 10, y: 4 }] },
      { x: -1, y: 0 },
      [STRAIGHT, 2]
    );

    expect(fanatic.gridPosition).toBeUndefined();
    expect(fanatic.sewerPit).toEqual({ x: 9, y: 4 });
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
