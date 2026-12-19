import Phaser from "phaser";

export const STEP_MS = 200;
export const LEAN = 0.45;

interface Point {
  x: number;
  y: number;
}

export function leanStep(scene: Phaser.Scene, mover: Point, to: Point): Promise<void> {
  return new Promise((resolve) => {
    scene.tweens.add({
      targets: mover,
      x: Phaser.Math.Linear(mover.x, to.x, LEAN),
      y: Phaser.Math.Linear(mover.y, to.y, LEAN),
      duration: STEP_MS * LEAN,
      ease: "Linear",
      onComplete: () => {
        resolve();
      },
    });
  });
}
