import type { Player } from "@/types/Player";
import { adjacentStanding } from "../skills";
import type { DiceController } from "./DiceController";

export interface DodgeResult {
  success: boolean;
  roll: number;
  target: number;
  modifiers: number;
}

export function leavingMarker(
  from: { x: number; y: number },
  to: { x: number; y: number },
  opponents: Player[]
): Player | undefined {
  const markers = adjacentStanding(from, opponents);
  const leaving = markers.find(({ gridPosition: at }) =>
    at && (Math.abs(to.x - at.x) > 1 || Math.abs(to.y - at.y) > 1)
  );
  return leaving ?? markers[0];
}

export class DodgeController {
  private diceController: DiceController;
  constructor(diceController: DiceController) {
    this.diceController = diceController;
  }

  public calculateDodgeModifiers(
    to: { x: number; y: number },
    opponents: Player[]
  ): number {
    const count = adjacentStanding(to, opponents).length;
    return count === 0 ? 0 : -count;
  }

  public attemptDodge(
{ player,to,opponents,modifiersOverride }: { player: Player; to: { x: number; y: number; }; opponents: Player[]; modifiersOverride?: number; }  ): DodgeResult {
    const target = player.stats.AG;
    const modifiers =
      modifiersOverride ?? this.calculateDodgeModifiers(to, opponents);
    const result = this.diceController.rollSkillCheck(
      { reason: "Dodge",target,modifier: modifiers,playerName: player.playerName }    );

    return {
      success: result.success,
      roll: result.roll,
      target,
      modifiers,
    };
  }
}
