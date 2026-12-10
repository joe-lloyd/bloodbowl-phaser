import { GameEventNames } from "@/types/events";
import type { Player } from "@/types/Player";
import { ballDropSquares } from "../../rules/fumblerooski";
import type { GameplayInteractionController } from "../GameplayInteractionController";
import { ballLeaver, showSteps } from "./movement";
import { refreshPlayerVisualization } from "./routes";

interface Square {
  x: number;
  y: number;
}

const BALL_GOLD = 0xf5c542;

function dropSquares(c: GameplayInteractionController, carrier: Player): Square[] {
  const from = carrier.gridPosition;
  if (!from) return [];
  return ballDropSquares(c.gameService.getState(), from, ({ x, y }) => c.getPlayerAt(x, y) !== null);
}

export function drawDropSquares(c: GameplayInteractionController, carrier: Player): void {
  c.pitch.clearLayer("highlight");
  for (const square of dropSquares(c, carrier)) c.pitch.highlightSquare(square, BALL_GOLD);
}

export function dropBallAt(
  c: GameplayInteractionController,
  { x, y, player }: { x: number; y: number; player: Player | null }
): void {
  const carrier = ballLeaver(c);
  if (!carrier) return;
  const legal = !player && dropSquares(c, carrier).some((square) => square.x === x && square.y === y);
  if (!legal || !c.gameService.dropBallWithFumblerooski(carrier.id, { x, y })) {
    c.eventBus.emit(
      GameEventNames.UI_Notification,
      `Pick a gold square next to ${carrier.playerName} to leave the ball.`
    );
    return;
  }
  c.pitch.clearLayer("highlight");
  c.currentStepId = "move";
  showSteps(c);
  refreshPlayerVisualization(c, carrier.id);
}
