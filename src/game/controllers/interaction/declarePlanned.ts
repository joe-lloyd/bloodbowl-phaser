import { GameEventNames } from "@/types/events";
import { settleActivationRoll } from "./activationRoll";
import type { GameplayInteractionController } from "./GameplayInteractionController";
import { declarationOptions } from "./plan";
import { publishPlan } from "./planSummary";
import { refreshPlayerVisualization } from "./routes";

export function stopPlan(c: GameplayInteractionController, playerId: string, why: string): void {
  c.eventBus.emit(GameEventNames.UI_Notification, why);
  c.clearWaypoints();
  c.pitch.clearPath();
  const acting =
    c.selectedPlayerId === playerId &&
    c.gameService.canActivate(playerId) &&
    !c.gameService.hasPlayerActed(playerId);
  if (!acting) {
    c.deselectPlayer();
    return;
  }
  refreshPlayerVisualization(c, playerId);
  publishPlan(c);
}

export async function declarePlanned(c: GameplayInteractionController, playerId: string): Promise<boolean> {
  const planned = c.undeclared;
  c.undeclared = null;
  if (!planned) return true;
  const declared = c.gameService.declareAction({
    playerId,
    action: planned.action,
    ...(planned.blockReplacement && { blockReplacement: planned.blockReplacement }),
    ...declarationOptions(planned),
  });
  if (!declared) {
    stopPlan(c, playerId, `Cannot declare ${planned.action} now.`);
    return false;
  }
  if (await settleActivationRoll(c, playerId, planned.action)) {
    publishPlan(c);
    return true;
  }
  stopPlan(c, playerId, "The activation roll changed the plan.");
  return false;
}
