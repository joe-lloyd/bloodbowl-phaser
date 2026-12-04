import { describe, expect, it } from "vitest";
import { PlayerStatus } from "../../src/types/Player";
import { SkillType } from "../../src/types/Skills";
import { GameEventNames } from "../../src/types/events";
import { fixtureValue } from "../../src/testing/fixtureValue";
import {
  MARKET,
  POW,
  PUSH,
  SEVENS,
  SEWER,
  type Pitch,
  blockAndPush,
  forceDice,
  pitchGame,
} from "../utils/pitchGame";

async function onTheBall(format: Pitch["format"]) {
  const { game } = pitchGame({
    format,
    team1: [
      { playerIndex: 0, x: 10, y: 7, hasBall: true },
      { playerIndex: 1, x: 15, y: 4 },
    ],
    team2: [{ playerIndex: 0, x: 19, y: 7, skills: [SkillType.ON_THE_BALL] }],
  });
  const passer = fixtureValue(game.ctx.teams[0].players[0]);
  const reactor = fixtureValue(game.ctx.teams[1].players[0]);
  const steps: { x: number; y: number }[] = [];
  game.ctx.eventBus.on(GameEventNames.PlayerMoved, ({ playerId, to }) => {
    if (playerId === reactor.id) steps.push(to);
  });
  await game.execute({ type: "declare-action", playerId: passer.id, action: "pass" });
  await game.execute({ type: "pass", playerId: passer.id, x: 15, y: 4 });
  await game.execute({ type: "use-reaction", accept: true });
  return steps;
}

describe("GB-P4 On the Ball after a pass", () => {
  it.each([
    { pitch: "market stalls", format: MARKET },
    { pitch: "sewer pits", format: SEWER },
  ])("walks round the $pitch towards the pass", async ({ format }) => {
    expect(await onTheBall(format)).toEqual([
      { x: 18, y: 6 },
      { x: 17, y: 6 },
      { x: 16, y: 6 },
    ]);
  });

  it("takes the straight line where the squares are plain", async () => {
    expect(await onTheBall(SEVENS)).toEqual([
      { x: 18, y: 6 },
      { x: 17, y: 5 },
      { x: 16, y: 4 },
    ]);
  });
});

const ARMOUR_HOLDS = [1, 1];
const ARMOUR_BREAKS = [6, 6];
const KNOCKED_OUT = [4, 5];

function powIntoPit(dice: number[]) {
  const { game, rolls } = pitchGame({
    format: SEWER,
    team1: [{ playerIndex: 0, x: 11, y: 4 }],
    team2: [{ playerIndex: 0, x: 10, y: 4 }],
  });
  forceDice(game.ctx.rng, [POW, ...dice]);
  return { game, rolls };
}

describe("GB-M8 a POW! into a sewer pit", () => {
  it("knocks the player down, rolls Armour, then drops them in standing", async () => {
    const { game, rolls } = powIntoPit(ARMOUR_HOLDS);
    const { defender } = await blockAndPush(game, { x: 9, y: 4 });

    expect(rolls).toEqual([
      "Block Roll pow",
      "Armour Roll (Human Lineman #1) 1,1",
    ]);
    expect(defender.gridPosition).toBeUndefined();
    expect(defender.sewerPit).toEqual({ x: 9, y: 4 });
    expect(defender.status).toBe(PlayerStatus.ACTIVE);
  });

  it("leaves a Knocked-out player out of the pit", async () => {
    const { game } = powIntoPit([...ARMOUR_BREAKS, ...KNOCKED_OUT]);
    const { defender } = await blockAndPush(game, { x: 9, y: 4 });

    expect(defender.gridPosition).toBeUndefined();
    expect(defender.sewerPit).toBeUndefined();
    expect(defender.status).toBe(PlayerStatus.KO);
  });

  it("lets the attacker follow up into the square the player left", async () => {
    const { game } = powIntoPit(ARMOUR_HOLDS);
    const { attacker } = await blockAndPush(game, { x: 9, y: 4 });
    await game.execute({ type: "choose-follow-up", followUp: true });

    expect(attacker.gridPosition).toEqual({ x: 10, y: 4 });
  });
});

const PIT_STAYS = 2;

function chainIntoPit() {
  const { game, rolls } = pitchGame({
    format: SEWER,
    team1: [
      { playerIndex: 0, x: 12, y: 4 },
      { playerIndex: 1, x: 10, y: 4 },
    ],
    team2: [
      { playerIndex: 0, x: 11, y: 4 },
      { playerIndex: 1, x: 10, y: 3 },
      { playerIndex: 2, x: 10, y: 5 },
    ],
  });
  forceDice(game.ctx.rng, [PUSH, PIT_STAYS]);
  return { game, rolls };
}

describe("GB-M8 a chain push that drops a team-mate in a sewer pit", () => {
  it("asks for the follow-up before the Turnover ends the turn", async () => {
    const { game, rolls } = chainIntoPit();
    const { attacker } = await blockAndPush(game, { x: 10, y: 4 });
    const teamMate = fixtureValue(game.ctx.teams[0].players[1]);
    const chained = await game.execute({ type: "choose-push-direction", x: 9, y: 4 });

    expect(chained.pendingDecision?.type).toBe("follow-up");
    expect(rolls).toEqual(["Block Roll push"]);
    expect(teamMate.sewerPit).toEqual({ x: 9, y: 4 });
    expect(game.ctx.gameService.getActiveTeamId()).toBe("team1");

    await game.execute({ type: "choose-follow-up", followUp: true });

    expect(attacker.gridPosition).toEqual({ x: 11, y: 4 });
    expect(game.ctx.gameService.getActiveTeamId()).toBe("team2");
    expect(rolls).toEqual(["Block Roll push", "Sewer Pit (Human Lineman #2) 2"]);
  });
});
