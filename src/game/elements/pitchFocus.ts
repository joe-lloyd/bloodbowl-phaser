import type Phaser from "phaser";
import type { DugoutBox } from "../../boundary/stadium";
import { isOnPitch, obstacleKindAt } from "../rules/pitchSquares";
import { activeLayout } from "../variants/activeMatch";
import type { Bench } from "./venue/backdrop";
import { gridPointToPixel, gridToPixel, ISO, type GridPosition } from "./GridUtils";

export type SquareFocus = { kind: "empty" } | { kind: "target"; label: string };

const BOXES: Record<DugoutBox, string> = {
  reserves: "Reserves",
  injured: "Injured",
  ko: "Knocked out",
  "sent off": "Sent off",
};

export function groundName(square: GridPosition, benches: readonly Bench[]): string | null {
  if (!isOnPitch(square)) return benchName(square, benches);
  const obstacle = obstacleKindAt(square);
  if (obstacle === "market-stall") return "Market stall · Wall";
  if (obstacle === "sewer-pit") return "Sewer pit · Fall risk";
  const { venue, cols, rows } = activeLayout();
  const edge = square.y === 0 || square.y === rows - 1 || square.x === 0 || square.x === cols - 1;
  return venue === "beach" && edge ? "Sand · No casualties" : null;
}

function benchName(square: GridPosition, benches: readonly Bench[]): string | null {
  for (const { squares } of benches) {
    for (const box of ["reserves", "injured", "ko", "sent off"] as const) {
      const match = squares[box].some(([x, y]) =>
        Math.floor(x) === square.x && Math.floor(y) === square.y
      );
      if (match) return BOXES[box];
    }
  }
  return null;
}

export function hatchSquare(scene: Phaser.Scene, square: GridPosition) {
  const hatch = scene.add.graphics().setName("marked_square");
  hatch.lineStyle(2, 0xffd69a, 0.9);
  for (let i = 1; i < 7; i++) {
    const row = square.y + i / 7;
    const a = gridPointToPixel(square.x + 0.06, row);
    const b = gridPointToPixel(square.x + 0.94, row);
    hatch.lineBetween(a.x, a.y, b.x, b.y);
  }
  return hatch;
}

export function pitchLabel(
  readout: Phaser.GameObjects.Container,
  square: GridPosition,
  label: { layer: "ground_label" | "target_label" | "marked_label"; text: string }
) {
  const { scene } = readout;
  const { zoom, worldView } = scene.cameras.main;
  const centre = gridToPixel(square.x, square.y);
  const rise = label.layer === "target_label" ? 1.65 : 0.65;
  const text = scene.add.text(centre.x, centre.y - ISO.tileHeight * rise, label.text.toUpperCase(), {
    fontFamily: '"Barlow Condensed", sans-serif',
    fontSize: "24px",
    fontStyle: "bold",
    color: "#fff8e9",
    backgroundColor: "#0c202e",
    padding: { x: 12, y: 6 },
  }).setOrigin(0.5, 1).setName(label.layer).setScale(0.55 / zoom);
  const inset = text.displayWidth / 2 + 6 / zoom;
  const left = worldView.left - readout.x + inset;
  const right = worldView.right - readout.x - inset;
  text.x = Math.max(left, Math.min(right, centre.x));
  text.y = Math.max(worldView.top - readout.y + text.displayHeight, text.y);
  readout.add(text);
  return text;
}

export function strokeLeg(
  graphics: Phaser.GameObjects.Graphics,
  leg: { from: GridPosition; to: GridPosition; color: number }
): void {
  const a = gridToPixel(leg.from.x, leg.from.y);
  const b = gridToPixel(leg.to.x, leg.to.y);
  graphics.lineStyle(4, leg.color, 0.8);
  graphics.beginPath();
  graphics.moveTo(a.x, a.y);
  graphics.lineTo(b.x, b.y);
  graphics.strokePath();
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  graphics.fillStyle(leg.color, 1);
  graphics.fillTriangle(
    x + 7 * dx, y + 7 * dy,
    x - 5 * dx + 6 * dy, y - 5 * dy - 6 * dx,
    x - 5 * dx - 6 * dy, y - 5 * dy + 6 * dx
  );
}
