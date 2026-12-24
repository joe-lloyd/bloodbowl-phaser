import { describe, expect, it } from "vitest";
import { watchRolls } from "../../scripts/coach/roll-worth/rolls";
import { FEATURES, type Roll, type Scene, viewOf } from "../../scripts/coach/roll-worth/scene";
import model from "../../scripts/coach/roll-worth/trees.json" with { type: "json" };
import { worthOf } from "../../scripts/coach/roll-worth/worth";
import { BlockResolutionService } from "../../src/services/BlockResolutionService";
import { createSimGame } from "../../src/simulation/runMatch";
import { GameEventNames } from "../../src/types/events";
import { RosterName } from "../../src/types/Team";

const FACES = [1, 2, 3, 4, 5, 6].map((roll) => BlockResolutionService.mapRollToResult(roll));
const PAIRS_OF_DICE = FACES.flatMap((a) => FACES.map((b) => [a, b]));

function everyBlockOf(isAttackerChoice: boolean, hates: boolean): Roll[] {
  const game = createSimGame(1, [RosterName.HUMAN, RosterName.WOOD_ELF], 0);
  const [attackers, defenders] = game.ctx.teams;
  const rolls: Roll[] = [];
  watchRolls(game, (_, roll) => {
    rolls.push(roll);
  });
  const { eventBus } = game.ctx;
  for (const { id: attackerId } of attackers.players)
    for (const { id: defenderId } of defenders.players)
      for (const results of PAIRS_OF_DICE) {
        const value = results.map(({ type }) => type);
        const thrown = { rollType: "Block Roll", diceType: "2D Block", total: 2, description: "", teamId: attackers.id };
        eventBus.emit(GameEventNames.DiceRoll, { ...thrown, value });
        if (hates && value.includes("skull")) eventBus.emit(GameEventNames.DiceRoll, { ...thrown, value: ["pow"] });
        eventBus.emit(GameEventNames.BlockDiceRolled, { attackerId, defenderId, numDice: 2, isAttackerChoice, results });
      }
  return rolls;
}

const scene: Scene = {
  turnsLeft: 4,
  activeSide: 1,
  acted: 2,
  moveLeft: 3,
  lead: [1, -1],
  rerolls: [2, 0],
  ball: { x: 5, y: 5 },
  toGoal: [6, 15],
  carrier: undefined,
  carrierSide: 1,
};

describe("what a roll is worth", () => {
  it.each([
    ["for either coach's choice", false],
    ["when Hatred throws a skull again", true],
  ])("gives every block the chance its first dice really have, %s", (_, hates) => {
    const rolls = [true, false].flatMap((choice) => everyBlockOf(choice, hates));
    expect(new Set(rolls.map(({ roll }) => roll))).toEqual(new Set(["Knockdown", "Fall"]));
    const surprise = rolls.reduce((sum, { success, chance }) => sum + Number(success) - chance, 0);
    expect(surprise).toBeCloseTo(0, 6);
  });

  it("reads the same moment from the side that rolls", () => {
    const roll = { roll: "Dodge", chance: 5 / 6, success: true, player: undefined };
    const seen = ([0, 1] as const).map((side) => viewOf(scene, { ...roll, side }));
    expect(seen).toEqual([
      [6, 30, 0, 31, 4, 4, 0, 0, 6, 15, 2, 3, 2],
      [6, 30, 0, 31, 4, 2, 2, 1, 15, 6, 2, 3, 0],
    ]);
  });

  it("adds up the leaf each tree reaches", () => {
    const tree = [[1, 9, 1, 0], [-1, 0, 0, 0.25], [-1, 0, 0, 0.5]];
    expect([9, 10].map((chance) => worthOf([0, chance], [tree, tree]))).toEqual([0.5, 1]);
  });

  it("feeds the trees the facts they were fitted on", () => {
    expect(model.features).toEqual(Object.keys(FEATURES));
  });
});
