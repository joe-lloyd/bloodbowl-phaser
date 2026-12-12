import type Phaser from "phaser";
import { gridToPixel, type GridPosition, ISO } from "./GridUtils";
import type { TargetTone } from "../../types/gameEvents/network";
import { prefersReducedMotion } from "../presentation/motion";

const COLOR: Record<TargetTone, number> = { attack: 0xe0453a, ball: 0xf5c542 };
const FILL: Record<TargetTone, number> = { attack: 0.26, ball: 0.22 };
const ENTER_SCALE: Record<TargetTone, number> = { attack: 0.3, ball: 0.7 };
const CASING = 0x08090b;
const SIZE = 0.9;
const ENTER_MS = 320;
const LEAVE_MS = 260;
const RIPPLE_MS = 480;

type Tile = Phaser.GameObjects.Container;

function diamond(scene: Phaser.Scene, fill: { color: number; alpha: number }): Phaser.GameObjects.Polygon {
  const w = ISO.tileWidth * SIZE;
  const h = ISO.tileHeight * SIZE;
  return scene.add.polygon(0, 0, [w / 2, 0, w, h / 2, w / 2, h, 0, h / 2], fill.color, fill.alpha);
}

export function tileOutline(scene: Phaser.Scene, color: number) {
  return diamond(scene, { color, alpha: 0 }).setStrokeStyle(3, color, 0.95);
}

function targetSurface(scene: Phaser.Scene, tone: TargetTone) {
  const casing = diamond(scene, { color: CASING, alpha: 0 }).setStrokeStyle(6, CASING, 0.45);
  const face = diamond(scene, { color: COLOR[tone], alpha: FILL[tone] }).setStrokeStyle(3, COLOR[tone], 1);
  return { tile: scene.add.container(0, 0, [casing, face]), face };
}

export function looseBallTile(scene: Phaser.Scene): Tile {
  return targetSurface(scene, "ball").tile.setScale(0.69).setAlpha(0.68);
}

export function drawTargetTile(scene: Phaser.Scene, square: GridPosition, tone: TargetTone): Tile {
  const centre = gridToPixel(square.x, square.y);
  const { tile, face } = targetSurface(scene, tone);
  tile.setPosition(centre.x, centre.y);
  if (prefersReducedMotion()) return tile;
  tile.setAlpha(0).setScale(ENTER_SCALE[tone]);
  scene.tweens.add({ targets: tile, alpha: 1, scale: 1, duration: ENTER_MS, ease: "Back.easeOut" });
  if (tone === "ball")
    scene.tweens.add({
      targets: face,
      fillAlpha: { from: 0.14, to: 0.32 },
      duration: 700,
      delay: ENTER_MS,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  return tile;
}

function ripple(scene: Phaser.Scene, tile: Tile): void {
  const ring = diamond(scene, { color: COLOR.ball, alpha: 0 }).setStrokeStyle(3, COLOR.ball, 0.9);
  ring.setPosition(tile.x, tile.y);
  tile.parentContainer.add(ring);
  scene.tweens.add({
    targets: ring,
    scale: 1.7,
    alpha: 0,
    duration: RIPPLE_MS,
    ease: "Quad.easeOut",
    onComplete: () => {
      ring.destroy();
    },
  });
}

export function leaveTargetTile(scene: Phaser.Scene, tile: Tile, landed: boolean): void {
  scene.tweens.killTweensOf(tile);
  scene.tweens.killTweensOf(tile.getAll());
  if (prefersReducedMotion()) {
    tile.destroy();
    return;
  }
  if (landed) ripple(scene, tile);
  scene.tweens.add({
    targets: tile,
    alpha: 0,
    scale: landed ? 1 : 0.55,
    duration: LEAVE_MS,
    ease: "Quad.easeIn",
    onComplete: () => {
      tile.destroy();
    },
  });
}
