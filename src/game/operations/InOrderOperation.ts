import { GamePhase } from "@/types/GameState";
import { GameOperation } from "../core/GameOperation";
import { type FlowContext } from "../core/GameFlowManager";

const DRIVE_OVER: ReadonlySet<GamePhase> = new Set([
  GamePhase.TOUCHDOWN,
  GamePhase.SETUP,
  GamePhase.HALFTIME,
  GamePhase.GAME_OVER,
]);

export const driveOver = (phase: GamePhase) => DRIVE_OVER.has(phase);

export class InOrderOperation extends GameOperation {
  public readonly name = "InOrder";

  private operations: GameOperation[];
  constructor(operations: GameOperation[]) {
    super();
    this.operations = operations;
  }

  async execute(context: FlowContext): Promise<void> {
    await Promise.resolve();
    for (const operation of this.operations) {
      if (driveOver(context.gameService.getPhase())) return;
      await context.flowManager.runToRest(operation);
    }
  }
}
