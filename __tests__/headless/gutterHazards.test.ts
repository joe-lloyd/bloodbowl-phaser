import { describe, expect, it } from "vitest";
import { SkillType } from "../../src/types/Skills";
import { GameEventNames } from "../../src/types/events";
import { fixtureValue } from "../../src/testing/fixtureValue";
import {
  MARKET,
  SEVENS,
  SEWER,
  type Pitch,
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
