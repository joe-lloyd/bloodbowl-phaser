import type Phaser from "phaser";
import { gridToPixel, type GridPosition, ISO } from "./GridUtils";
import { prefersReducedMotion } from "../presentation/motion";

export const OTHER_COACH_TARGET_LAYER = "other_coach_target";

const COLOR = 0xff3b30;
const CASING = 0x08090b;
const RX = ISO.tileWidth * 0.46;
const RY = ISO.tileHeight * 0.46;
const TICK = 7;
const DASH = 6;
const GAP = 5;
const ARROW = 9;

interface Point {
  x: number;
  y: number;
}

function ringRadiusAlong(ux: number, uy: number): number {
  return (RX * RY) / Math.hypot(RY * ux, RX * uy);
}

function dashedLine(graphics: Phaser.GameObjects.Graphics, from: Point, to: Point): void {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  for (let at = 0; at < length - ARROW; at += DASH + GAP) {
    const end = Math.min(at + DASH, length - ARROW);
    graphics.lineBetween(from.x + ux * at, from.y + uy * at, from.x + ux * end, from.y + uy * end);
  }
  const angle = Math.atan2(uy, ux);
  graphics.fillTriangle(
    to.x,
    to.y,
    to.x - ARROW * Math.cos(angle - Math.PI / 6),
    to.y - ARROW * Math.sin(angle - Math.PI / 6),
    to.x - ARROW * Math.cos(angle + Math.PI / 6),
    to.y - ARROW * Math.sin(angle + Math.PI / 6)
  );
}

function connector(scene: Phaser.Scene, from: Point, to: Point): Phaser.GameObjects.Graphics[] {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  const trim = ringRadiusAlong(ux, uy);
  if (Number.isNaN(trim) || length < 2 * trim + ARROW + DASH) return [];
  const start = { x: from.x + ux * trim, y: from.y + uy * trim };
  const end = { x: to.x - ux * trim, y: to.y - uy * trim };
  const graphics = scene.add.graphics();
  graphics.lineStyle(4, CASING, 0.35);
  dashedLine(graphics, start, end);
  graphics.lineStyle(2, COLOR, 0.75);
  graphics.fillStyle(COLOR, 0.75);
  dashedLine(graphics, start, end);
  return [graphics];
}

function reticle(scene: Phaser.Scene, centre: Point): Phaser.GameObjects.Container {
  const casing = scene.add.ellipse(0, 0, RX * 2, RY * 2, COLOR, 0.08).setStrokeStyle(5, CASING, 0.45);
  const ring = scene.add.ellipse(0, 0, RX * 2, RY * 2).setStrokeStyle(2.5, COLOR, 0.9);
  const ticks = scene.add.graphics();
  ticks.lineStyle(2.5, COLOR, 0.9);
  ticks.lineBetween(-RX - TICK, 0, -RX + TICK, 0);
  ticks.lineBetween(RX - TICK, 0, RX + TICK, 0);
  ticks.lineBetween(0, -RY - TICK / 2, 0, -RY + TICK / 2);
  ticks.lineBetween(0, RY - TICK / 2, 0, RY + TICK / 2);
  return scene.add.container(centre.x, centre.y, [casing, ring, ticks]);
}

export function drawOtherCoachTarget(
  scene: Phaser.Scene,
  from: GridPosition,
  targets: GridPosition[]
): Phaser.GameObjects.Container {
  const start = gridToPixel(from.x, from.y);
  const parts = targets.flatMap((square) => {
    const centre = gridToPixel(square.x, square.y);
    return [...connector(scene, start, centre), reticle(scene, centre)];
  });
  const marker = scene.add.container(0, 0, parts).setName(OTHER_COACH_TARGET_LAYER);
  if (!prefersReducedMotion())
    scene.tweens.add({
      targets: marker,
      alpha: { from: 1, to: 0.55 },
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  return marker;
}
