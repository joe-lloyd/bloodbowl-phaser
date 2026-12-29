import type Phaser from "phaser";
import { ISO } from "../game/elements/GridUtils";
import { prefersReducedMotion } from "../game/presentation/motion";
import type { Point } from "./padStops";

const GROUND_DEPTH = 60;
const ARROW_DEPTH = 49_000;
const ARROW_RISE = 88;
const ARROW_SIZE = 13;
const CORNER = 0.34;
const SLIDE_MS = 80;
const CASING = 0x08_09_0b;
const POINTING = 0xff_e0_8a;
const CARRYING = 0x7c_f2_a4;

export interface PadMarker {
  show(at: Point): void;
  hide(): void;
  setCarrying(carrying: boolean): void;
}

type Graphics = Phaser.GameObjects.Graphics;

const CORNERS: readonly [Point, Point, Point, Point] = [
  { x: 0, y: -ISO.tileHeight / 2 },
  { x: ISO.tileWidth / 2, y: 0 },
  { x: 0, y: ISO.tileHeight / 2 },
  { x: -ISO.tileWidth / 2, y: 0 },
];

const towards = (from: Point, to: Point): Point => ({
  x: from.x + (to.x - from.x) * CORNER,
  y: from.y + (to.y - from.y) * CORNER,
});

function drawBrackets(graphics: Graphics, width: number, color: number): void {
  graphics.lineStyle(width, color, 1);
  for (const [index, corner] of CORNERS.entries()) {
    const before = CORNERS[(index + 3) % 4] ?? corner;
    const after = CORNERS[(index + 1) % 4] ?? corner;
    const start = towards(corner, before);
    const end = towards(corner, after);
    graphics.beginPath();
    graphics.moveTo(start.x, start.y);
    graphics.lineTo(corner.x, corner.y);
    graphics.lineTo(end.x, end.y);
    graphics.strokePath();
  }
}

function drawArrow(graphics: Graphics, color: number): void {
  const top = -ARROW_RISE;
  graphics.fillStyle(color, 1);
  graphics.lineStyle(4, CASING, 1);
  graphics.beginPath();
  graphics.moveTo(-ARROW_SIZE, top);
  graphics.lineTo(ARROW_SIZE, top);
  graphics.lineTo(0, top + ARROW_SIZE * 1.2);
  graphics.closePath();
  graphics.strokePath();
  graphics.fillPath();
}

export function drawPadMarker(scene: Phaser.Scene): PadMarker {
  const layer = (depth: number) =>
    scene.add.graphics().setDepth(depth).setName("pad_marker").setVisible(false);
  const ground = layer(GROUND_DEPTH);
  const arrow = layer(ARROW_DEPTH);
  const layers = [ground, arrow];
  const paint = (color: number) => {
    ground.clear();
    drawBrackets(ground, 9, CASING);
    drawBrackets(ground, 5, color);
    arrow.clear();
    drawArrow(arrow, color);
  };
  paint(POINTING);
  return {
    show({ x, y }) {
      scene.tweens.killTweensOf(layers);
      if (ground.visible && !prefersReducedMotion())
        scene.tweens.add({ targets: layers, x, y, duration: SLIDE_MS, ease: "Quad.easeOut" });
      else for (const graphics of layers) graphics.setPosition(x, y).setVisible(true);
    },
    hide() {
      scene.tweens.killTweensOf(layers);
      for (const graphics of layers) graphics.setVisible(false);
    },
    setCarrying(carrying) {
      paint(carrying ? CARRYING : POINTING);
    },
  };
}
