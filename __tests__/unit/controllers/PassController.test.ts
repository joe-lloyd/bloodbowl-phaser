import { playerWith } from "./controllerFixtures";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { describe, it, expect } from "vitest";
import { BallMovementController } from "../../../src/game/controllers/BallMovementController";
import { DiceController } from "../../../src/game/controllers/DiceController";
import {
  PassController,
  type PassRange,
} from "../../../src/game/controllers/PassController";
import { EventBus } from "../../../src/services/EventBus";
import { type IRNGService } from "../../../src/services/rng/RNGService";
import { type Player, PlayerStatus } from "../../../src/types/Player";

const fixedRandom = (roll: number): IRNGService => ({
  rollDie: () => roll,
  rollMultipleDice: (count) => Array.from({ length: count }, () => roll),
  getSeed: () => 0,
  getInitialSeed: () => 0,
  captureState: () => ({ version: 1, initialSeed: 0, currentSeed: 0 }),
  restoreState: () => undefined,
});

function passerWith(roll: number): PassController {
  const dice = new DiceController(new EventBus(), fixedRandom(roll));
  return new PassController(new EventBus(), new BallMovementController(dice), dice);
}

const opponent = (
  id: string,
  x: number,
  status: PlayerStatus = PlayerStatus.ACTIVE
): Player =>
  playerWith(({
    id,
    teamId: "team2",
    playerName: id,
    gridPosition: { x, y: 7 },
    stats: { MA: 6, ST: 3, AG: 3, PA: 3, AV: 8 },
    status,
    skills: [],
  }));

const thrower = playerWith({
  id: "player1",
  teamId: "team1",
  playerName: "Test Thrower",
  gridPosition: { x: 10, y: 5 },
  stats: { MA: 6, ST: 3, AG: 3, PA: 3, AV: 8 },
  status: PlayerStatus.ACTIVE,
});

const quickPass: PassRange = {
  type: "Quick Pass",
  modifier: 0,
  minDistance: 0,
  maxDistance: 3,
};

describe("PassController", () => {
  it.each([
    { label: "a Quick Pass of two squares", to: { x: 7, y: 5 }, type: "Quick Pass", modifier: 0 },
    { label: "a Long Bomb of thirteen squares", to: { x: 18, y: 5 }, type: "Long Bomb", modifier: -3 },
  ])("measures $label", ({ to, type, modifier }) => {
    expect(passerWith(1).measureRange({ x: 5, y: 5 }, to)).toMatchObject({ type, modifier });
  });

  it("uses the radial range ruler, not Chebyshev bands, for diagonals", () => {
    const range = passerWith(1).measureRange({ x: 13, y: 13 }, { x: 16, y: 16 });
    expect(range.type).toBe("Short Pass");
    expect(range.modifier).toBe(-1);
  });

  it("reports out-of-range targets via rangeValue", () => {
    expect(
      PassController.rangeValue({ x: 13, y: 13 }, { x: 0, y: 0 })
    ).toBeNull();
    expect(
      PassController.rangeValue({ x: 13, y: 13 }, { x: 15, y: 13 })
    ).toBe(0);
  });

  it.each([
    { label: "a natural 6 is accurate", roll: 6, accurate: true, fumbled: false },
    { label: "a natural 1 fumbles", roll: 1, accurate: false, fumbled: true },
    { label: "a roll that meets the target is accurate", roll: 3, accurate: true, fumbled: false },
    { label: "a roll under the target is inaccurate but not a fumble", roll: 2, accurate: false, fumbled: false },
  ])("test accuracy: $label", ({ roll, accurate, fumbled }) => {
    expect(
      passerWith(roll).testAccuracy({ player: thrower, passRange: quickPass, markingOpponents: 0 })
    ).toMatchObject({ accurate, fumbled, roll });
  });

  it.each([
    { label: "an accurate pass", roll: 6, accurate: true, fumbled: false },
    { label: "an inaccurate pass is not fumbled", roll: 2, accurate: false, fumbled: false },
  ])("attempts a pass: $label", async ({ roll, accurate, fumbled }) => {
    const result = await passerWith(roll).attemptPass({
      player: thrower,
      from: { x: 5, y: 5 },
      to: { x: 7, y: 5 },
      markingOpponents: 0,
    });
    expect(result).toMatchObject({ accurate, fumbled });
  });

  it("scatters a pass from its target square", () => {
    expect(passerWith(1).scatterPass({ x: 7, y: 5 })).toEqual([
      { x: 7, y: 5 },
      { x: 6, y: 4 },
      { x: 5, y: 3 },
      { x: 4, y: 2 },
    ]);
  });

  it.each([
    { label: "a square on the straight ruler", to: { x: 5, y: 10 }, square: { x: 5, y: 7 }, overlaps: true },
    { label: "a square off the ruler line", to: { x: 5, y: 10 }, square: { x: 7, y: 7 }, overlaps: false },
    { label: "a square beyond the landing endpoint", to: { x: 5, y: 10 }, square: { x: 5, y: 12 }, overlaps: false },
    { label: "a square on a diagonal ruler", to: { x: 10, y: 10 }, square: { x: 7, y: 7 }, overlaps: true },
  ])("the range ruler overlaps $label: $overlaps", ({ to, square, overlaps }) => {
    expect(PassController.rulerOverlaps({ x: 5, y: 5 }, to, square)).toBe(overlaps);
  });

  it.each([
    { label: "an accurate pass", isAccurate: true, modifier: -3 },
    { label: "an inaccurate pass", isAccurate: false, modifier: -2 },
  ])("returns only standing under-ruler opponents, with the modifier for $label", ({ isAccurate, modifier }) => {
    const opps = [opponent("o1", 5), opponent("o2", 8)];
    const result = passerWith(1).checkInterceptions({
      from: { x: 5, y: 5 },
      target: { x: 5, y: 10 },
      opponents: opps,
      isAccurate,
    });
    expect(result.map((r) => r.playerId)).toEqual(["o1"]);
    expect(fixtureValue(result[0]).modifier).toBe(modifier);
  });

  it("excludes an opponent that has lost its tackle zone", () => {
    const opps = [opponent("o1", 5, PlayerStatus.PRONE)];
    const result = passerWith(1).checkInterceptions({
      from: { x: 5, y: 5 },
      target: { x: 5, y: 10 },
      opponents: opps,
      isAccurate: true,
    });
    expect(result).toHaveLength(0);
  });

  it("getInterceptionSquares returns every square the ruler touches", () => {
    const zone = passerWith(1).getInterceptionSquares(
      { x: 5, y: 5 },
      { x: 10, y: 5 }
    );
    const keys = new Set(zone.map((s) => `${String(s.x)},${String(s.y)}`));
    expect(keys.has("7,5")).toBe(true);
    expect(keys.has("7,4")).toBe(true);
    expect(keys.has("7,6")).toBe(true);
    expect(keys.has("7,3")).toBe(false);
    expect(keys.has("7,7")).toBe(false);
    expect(keys.has("5,5")).toBe(false);
    expect(keys.has("10,5")).toBe(false);
  });

  it("getInterceptionSquares widens to flank a diagonal pass line", () => {
    const zone = passerWith(1).getInterceptionSquares(
      { x: 5, y: 5 },
      { x: 9, y: 9 }
    );
    const keys = new Set(zone.map((s) => `${String(s.x)},${String(s.y)}`));
    expect(keys.has("6,6")).toBe(true);
    expect(keys.has("7,6")).toBe(true);
    expect(keys.has("6,7")).toBe(true);
  });

  it.each([
    { label: "subtracts marking and fails a roll of 3", roll: 3, baseModifier: -3, marking: 2, success: false },
    { label: "lets a natural 6 always intercept", roll: 6, baseModifier: -3, marking: 1, success: true },
  ])("attempts an interception: $label", ({ roll, baseModifier, marking, success }) => {
    expect(passerWith(roll).attemptInterception(thrower, baseModifier, marking)).toEqual({
      success,
      roll,
    });
  });
});
