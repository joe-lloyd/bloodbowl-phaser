import { activeRules } from "../variants/activeMatch";
import type { DiceController } from "./DiceController";
import { d8Offset, scatterPath } from "../rules/scatter";

type MovementDice = Pick<DiceController, "rollD8" | "rollMultipleD8" | "rollD3" | "rollD6" | "rollLowerOf2D6">;

export class BallMovementController {
  private diceController: MovementDice;
  constructor(diceController: MovementDice) {
    this.diceController = diceController;
  }

  public bounce(position: { x: number; y: number }): { x: number; y: number } {
    return this.calculateScatterStep(position, "Bounce");
  }

  public scatter(
    position: {
      x: number;
      y: number;
    },

    rollType: "Scatter" | "Team-mate Scatter" = "Scatter",
    squares = 3
  ): { x: number; y: number }[] {
    return scatterPath(
      position,
      this.diceController.rollMultipleD8(rollType, squares)
    );
  }

  public deviate(
    position: { x: number; y: number },

    useKickD3 = false,

    teamId?: string
  ): { x: number; y: number } {
    const direction = this.diceController.rollD8(
      "Kickoff Deviate Direction",
      teamId
    );

    const distance = useKickD3
      ? this.diceController.rollD3("Kickoff Deviate Distance (Kick)", teamId)
      : this.kickDistance(teamId);

    return d8Offset(position, direction, distance);
  }

  private kickDistance(teamId?: string): number {
    return activeRules().kickDeviation === "d6"
      ? this.diceController.rollD6("Kickoff Deviate Distance", teamId)
      : this.diceController.rollLowerOf2D6("Kickoff Deviate Distance", teamId);
  }

  private calculateScatterStep(
    position: { x: number; y: number },
    reason: string
  ): { x: number; y: number } {
    const direction = this.diceController.rollD8(reason);
    return d8Offset(position, direction, 1);
  }
}
