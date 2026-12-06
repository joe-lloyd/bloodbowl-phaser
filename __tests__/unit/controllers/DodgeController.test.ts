import { playerWith } from "./controllerFixtures";
import { describe, it, expect } from "vitest";
import { DodgeController } from "../../../src/game/controllers/DodgeController";
import { DiceController } from "../../../src/game/controllers/DiceController";
import { EventBus } from "../../../src/services/EventBus";
import { type IRNGService } from "../../../src/services/rng/RNGService";
import {
  PlayerCondition,
  PlayerStatus,
} from "../../../src/types/Player";

const fixedRandom = (roll: number): IRNGService => ({
  rollDie: () => roll,
  rollMultipleDice: (count) => Array.from({ length: count }, () => roll),
  getSeed: () => 0,
  getInitialSeed: () => 0,
  captureState: () => ({ version: 1, initialSeed: 0, currentSeed: 0 }),
  restoreState: () => undefined,
});

const dodgeController = (roll: number) =>
  new DodgeController(new DiceController(new EventBus(), fixedRandom(roll)));

const dodger = (agility: number) =>
  playerWith({
    id: "player1",
    teamId: "team1",
    playerName: "Test Player",
    gridPosition: { x: 5, y: 5 },
    stats: { MA: 6, ST: 3, AG: agility, PA: 3, AV: 8 },
    status: PlayerStatus.ACTIVE,
  });

const activeAt = (id: string, x: number, y: number) =>
  playerWith({ id, gridPosition: { x, y }, status: PlayerStatus.ACTIVE });

describe("DodgeController", () => {
  it.each([
    { label: "an active opponent next to the square", opponent: activeAt("opp1", 6, 5), required: true },
    { label: "an active opponent ten squares away", opponent: activeAt("opp1", 10, 10), required: false },
    {
      label: "a prone opponent next to the square",
      opponent: playerWith({ id: "opp1", gridPosition: { x: 6, y: 5 }, status: PlayerStatus.PRONE }),
      required: false,
    },
  ])("requires a dodge to leave a tackle zone only for $label", ({ opponent, required }) => {
    expect(dodgeController(4).isDodgeRequired({ x: 5, y: 5 }, [opponent])).toBe(required);
  });

  it.each([
    {
      label: "two active opponents in the destination tackle zone",
      opponents: [activeAt("opp1", 7, 5), activeAt("opp2", 6, 6)],
      modifier: -2,
    },
    {
      label: "a Distracted opponent (still Standing) beside an active one",
      opponents: [
        playerWith({
          id: "opp1",
          gridPosition: { x: 7, y: 5 },
          status: PlayerStatus.ACTIVE,
          conditions: [{ type: PlayerCondition.DISTRACTED }],
        }),
        activeAt("opp2", 6, 6),
      ],
      modifier: -1,
    },
  ])("takes -1 per opponent in the destination zone: $label", ({ opponents, modifier }) => {
    expect(dodgeController(4).calculateDodgeModifiers({ x: 6, y: 5 }, opponents)).toBe(modifier);
  });

  it.each([
    { roll: 3, success: true },
    { roll: 2, success: false },
  ])("a dodge roll of $roll against AG 3 succeeds: $success", ({ roll, success }) => {
    const result = dodgeController(roll).attemptDodge({
      player: dodger(3),
      to: { x: 6, y: 5 },
      opponents: [],
    });
    expect(result).toMatchObject({ success, roll });
  });

  it("applies the destination zone's -1 to the dodge roll", () => {
    const result = dodgeController(3).attemptDodge({
      player: dodger(3),
      to: { x: 6, y: 5 },
      opponents: [activeAt("opp1", 7, 5)],
    });
    expect(result).toMatchObject({ success: false, roll: 3, modifiers: -1 });
  });

  it("handles AG 2+ with no modifiers", () => {
    const result = dodgeController(2).attemptDodge({
      player: dodger(2),
      to: { x: 6, y: 5 },
      opponents: [],
    });
    expect(result).toMatchObject({ success: true, target: 2 });
  });
});
