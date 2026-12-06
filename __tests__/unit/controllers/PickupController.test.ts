import { diceWith, busWith } from "./controllerFixtures";
import { playerWith } from "./controllerFixtures";
import { describe, it, expect } from "vitest";
import { PickupController } from "../../../src/game/controllers/PickupController";
import { PlayerStatus } from "../../../src/types/Player";

describe("PickupController", () => {
  it.each([
    { name: "meets the target AG", ag: 3, roll: 3, success: true },
    { name: "is below the target AG", ag: 3, roll: 2, success: false },
    { name: "is a natural 1, which fails even at AG 1", ag: 1, roll: 1, success: false },
    { name: "is a natural 6, which succeeds past an unreachable AG", ag: 7, roll: 6, success: true },
  ])("a pickup roll that $name gives success $success", ({ ag, roll, success }) => {
    const dice = diceWith();
    const controller = new PickupController(busWith(), dice);
    const player = playerWith({
      id: "p1",
      stats: { AG: ag },
      gridPosition: { x: 5, y: 5 },
      teamId: "team1",
      status: PlayerStatus.ACTIVE,
    });
    dice.rollD6.mockReturnValue(roll);

    const result = controller.attemptPickup(player, 0);

    expect(result.success).toBe(success);
  });
});
