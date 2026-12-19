import { describe, expect, it } from "vitest";
import { BLOCK_ROLL, freezesTime } from "../../src/game/presentation/walkRolls";

describe("which rolls freeze the pitch while the dice are in the air", () => {
  it.each([
    ["Dodge (Grim)", true],
    ["Rush (Grim)", true],
    ["Jump (Grim)", true],
    ["Pickup (Grim)", true],
    ["Secure the Ball (Grim)", true],
    [BLOCK_ROLL, true],
    ["Armour Roll (Grim)", true],
    ["Foul Armour Roll (Grim)", true],
    ["Armor Check", true],
    ["Injury Roll (Grim)", true],
    ["Injury by the Crowd (Grim)", true],
    ["Pass (Grim)", false],
    ["Catch (Grim)", false],
    ["Scatter", false],
    ["Tentacles (Grim)", false],
    ["Weather", false],
  ])("%s freezes: %s", (rollType, frozen) => {
    expect(freezesTime(rollType)).toBe(frozen);
  });
});
