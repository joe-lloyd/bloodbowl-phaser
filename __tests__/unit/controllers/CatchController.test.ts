import { playerWith } from "./controllerFixtures";
import { describe, it, expect, beforeEach } from "vitest";
import { CatchController } from "../../../src/game/controllers/CatchController";
import { PlayerStatus } from "../../../src/types/Player";

const marking = [
  playerWith({ id: "opp1", gridPosition: { x: 5, y: 6 }, status: PlayerStatus.ACTIVE }),
  playerWith({ id: "opp2", gridPosition: { x: 6, y: 6 }, status: PlayerStatus.ACTIVE }),
];

describe("CatchController", () => {
  let controller: CatchController;

  beforeEach(() => {
    controller = new CatchController();
  });

  it.each([
    { label: "a bounce", input: { opponents: [], isBounce: true }, expected: -1 },
    { label: "a throw-in", input: { opponents: [], isBounce: false, isThrowIn: true }, expected: -1 },
    { label: "each marking opponent", input: { opponents: marking }, expected: -2 },
    { label: "a bounce with two marking opponents", input: { opponents: marking, isBounce: true }, expected: -3 },
  ])("applies the catch modifier for $label", ({ input, expected }) => {
    expect(controller.calculateModifiers({ position: { x: 5, y: 5 }, ...input })).toBe(expected);
  });

  it.each([
    { label: "two adjacent active opponents", opponents: marking, count: 2 },
    {
      label: "a prone opponent",
      opponents: [playerWith({ id: "opp1", gridPosition: { x: 5, y: 6 }, status: PlayerStatus.PRONE })],
      count: 0,
    },
    {
      label: "a distant opponent",
      opponents: [playerWith({ id: "opp1", gridPosition: { x: 8, y: 8 }, status: PlayerStatus.ACTIVE })],
      count: 0,
    },
    {
      label: "an opponent on the same square",
      opponents: [playerWith({ id: "opp1", gridPosition: { x: 5, y: 5 }, status: PlayerStatus.ACTIVE })],
      count: 0,
    },
  ])("counts only active marking opponents: $label", ({ opponents, count }) => {
    expect(controller.countMarkingOpponents({ x: 5, y: 5 }, opponents)).toBe(count);
  });
});
