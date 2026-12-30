import type { HighlightMarker, HighlightPitch } from "../../managers/HighlightManager";
import type { MovementValidator } from "../../validators/MovementValidator";
import type { SeatedTeams } from "../../seating";
import type { Team } from "@/types/Team";
import type { RouteStep } from "../../rules/jump";
import type { RerollableRoll } from "../../rules/rollPreview";

export type InteractionMarker = HighlightMarker;

export type InteractionPitch = HighlightPitch & {
  getPixelPosition(gridX: number, gridY: number): { x: number; y: number };
  worldToGrid(worldX: number, worldY: number): { x: number; y: number };
  clearPassVisualization(): void;
  clearLayer(name: string): void;
  drawJumpTargets(fan: {
    from: { x: number; y: number };
    landings: { dest: { x: number; y: number }; rolls: RerollableRoll[] }[];
    hovered: { x: number; y: number } | null;
  }): void;
  drawMovementPath(path: readonly RouteStep[], rolls: RerollableRoll[], movementLeft?: number): void;
  drawRangeOverlay(reachable: { x: number; y: number }[]): void;
  drawSprintRisks(risks: { x: number; y: number }[]): void;
  drawTackleZones(zones: { x: number; y: number }[]): void;
  drawPassZones(ranges: Map<string, { x: number; y: number }[]>): void;
  drawPassLine(from: { x: number; y: number }, to: { x: number; y: number }, passType: string): void;
  drawInterceptZone(
    from: { x: number; y: number },
    to: { x: number; y: number },
    options: { zoneSquares: { x: number; y: number }[]; threatSquares: { x: number; y: number }[] }
  ): void;
  drawHandoffTargets(targets: { x: number; y: number }[]): void;
  highlightHoverSquare(gridX: number, gridY: number, focus?: "square" | "target"): void;
  drawAssistRings(ours: { x: number; y: number }[], theirs: { x: number; y: number }[]): void;
  drawInterceptionRolls(rolls: { square: { x: number; y: number }; target: number }[]): void;
};

export interface InteractionScene {
  teams: SeatedTeams;
  team1: Team;
  team2: Team;
  kickingTeam: Team;
  highlightPlayer(playerId: string, color?: number): void;
  unhighlightPlayer(playerId: string): void;
  events: {
    on(event: string, listener: () => void): unknown;
    off(event: string, listener: () => void): unknown;
  };
  cameras: { main: { worldView: { x: number; y: number }; zoom: number } };
  scale: { width: number; height: number };
  playerSettled?(playerId: string): Promise<void>;
}

export type InteractionMovement = Pick<MovementValidator, "findPath" | "findReachableSquares">;
