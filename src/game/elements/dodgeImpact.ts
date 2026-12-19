import type Phaser from "phaser";
import { CONTACT_MS, type DodgeMotion } from "../presentation/dodgeMotion";

function glint(runner: Phaser.GameObjects.Container, headY: number): void {
  const { scene, x, y, depth } = runner;
  const flash = scene.add.graphics().setPosition(x, y + headY * 0.74).setDepth(depth + 60);
  flash.fillStyle(0xffed94, 1);
  flash.fillTriangle(-2, -4, 1, -3, -6, -13);
  flash.fillTriangle(4, -2, 4, 1, 13, -5);
  flash.fillTriangle(1, 3, 4, 2, 8, 10);
  flash.fillTriangle(-4, 0, -3, 3, -12, 5);
  scene.tweens.add({
    targets: flash,
    scale: 1.4,
    alpha: 0,
    duration: 145,
    onComplete: () => { flash.destroy(); },
  });
}

function kickUpTurf(runner: Phaser.GameObjects.Container, spread: number): void {
  const { scene, x, y, depth } = runner;
  for (const dx of [-11, -6, 8, 13]) {
    const fleck = scene.add.ellipse(x + dx, y, 3, 1.8, 0xd2c493, 0.65).setDepth(depth + 1);
    scene.tweens.add({
      targets: fleck,
      x: x + dx * spread,
      y: y - (Math.abs(dx) % 5) - 3,
      alpha: 0,
      duration: 215,
      onComplete: () => { fleck.destroy(); },
    });
  }
}

export function dodgeImpact(runner: Phaser.GameObjects.Container, headY: number, motion: DodgeMotion): void {
  const { scene } = runner;
  if (motion.failed && motion.marker) {
    scene.time.delayedCall(CONTACT_MS, () => {
      if (runner.active && runner.visible) glint(runner, headY);
    });
  }
  const impact = CONTACT_MS + (motion.failed ? (motion.duration - CONTACT_MS) * 0.54 : 35);
  scene.time.delayedCall(impact, () => {
    if (runner.active && runner.visible) kickUpTurf(runner, motion.failed ? 2 : 1.4);
  });
}
