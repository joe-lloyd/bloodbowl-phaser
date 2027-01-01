import { describe, expect, it } from "vitest";
import { GameEventNames } from "../../src/types/events";
import { KickoffController } from "../../src/game/controllers/KickoffController";
import { BallMovementController } from "../../src/game/controllers/BallMovementController";
import type { HeadlessGame } from "../../src/headless/HeadlessGame";
import { ROLLED_TOGETHER } from "../../src/ui/components/hud/diceTrayData";
import { SkillType } from "../../src/types/Skills";
import { throwTeamMate } from "../utils/declared-actions";
import { SEVENS, STREET, bounceFrom, forceDice, pitchGame } from "../utils/pitchGame";

const rollTypes = (game: HeadlessGame): string[] => {
  const types: string[] = [];
  game.ctx.eventBus.on(GameEventNames.DiceRoll, (roll) => {
    types.push(roll.rollType);
  });
  return types;
};

const deviate = (): Promise<string[]> => {
  const { game } = pitchGame({ format: SEVENS });
  const types = rollTypes(game);
  forceDice(game.ctx.rng, [3, 2, 4]);
  const dice = game.ctx.gameService.getDiceController();
  new KickoffController({ movementController: new BallMovementController(dice), diceController: dice })
    .calculateKickDestination({ targetX: 14, targetY: 5, isTeam1Kicking: true });
  return Promise.resolve(types);
};

const throwIn = async (): Promise<string[]> => {
  const { game } = pitchGame({ format: SEVENS });
  const types = rollTypes(game);
  forceDice(game.ctx.rng, [2, 3, 3]);
  await game.ctx.gameService.throwInBall({ x: 0, y: 3 }, { ball: 0, toward: { x: -1, y: 3 } });
  return types;
};

const ricochet = async (): Promise<string[]> => {
  const { game } = pitchGame({ format: STREET });
  const types = rollTypes(game);
  forceDice(game.ctx.rng, [2, 3, 4, 5, 5]);
  await bounceFrom(game, { x: 10, y: 0 });
  return types;
};

const swoop = async (): Promise<string[]> => {
  const { game } = pitchGame({
    format: SEVENS,
    team1: [
      { playerIndex: 0, x: 4, y: 5, skills: [SkillType.THROW_TEAM_MATE] },
      { playerIndex: 1, x: 5, y: 5, skills: [SkillType.RIGHT_STUFF, SkillType.SWOOP] },
    ],
    team2: [{ playerIndex: 0, x: 16, y: 9 }],
  });
  const types = rollTypes(game);
  forceDice(game.ctx.rng, [6, 3, 2, 6]);
  await throwTeamMate(game, { x: 8, y: 5 }, "east");
  return types;
};

const CASES = [
  { pair: ["Kickoff Deviate Direction", "Kickoff Deviate Distance"], play: deviate },
  { pair: ["Throw-in Direction", "Throw-in Distance"], play: throwIn },
  { pair: ["Wall Ricochet Direction", "Wall Ricochet Distance"], play: ricochet },
  { pair: ["Swoop Direction", "Swoop Distance"], play: swoop },
] as const;

describe("rolls the dice tray throws together", () => {
  it("has an engine check for every pair the tray throws together", () => {
    expect(CASES.map(({ pair }) => pair)).toEqual(ROLLED_TOGETHER);
  });

  it.each(CASES)("the engine rolls $pair.0 then $pair.1 back to back", async ({ pair, play }) => {
    const types = await play();
    const at = types.indexOf(pair[0]);
    expect(types.slice(at, at + 2)).toEqual(pair);
  });
});
