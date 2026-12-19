import Phaser from "phaser";

export const STEP_MS = 200;
export const LEAN = 0.45;

interface Point {
  x: number;
  y: number;
}

export function leanStep(scene: Phaser.Scene, mover: Point, to: Point): Promise<void> {
  return slide(scene, mover, {
    x: Phaser.Math.Linear(mover.x, to.x, LEAN),
    y: Phaser.Math.Linear(mover.y, to.y, LEAN),
  });
}

export function returnStep(scene: Phaser.Scene, mover: Point, home: Point): Promise<void> {
  return slide(scene, mover, home);
}

function slide(scene: Phaser.Scene, mover: Point, to: Point): Promise<void> {
  return new Promise((resolve) => {
    scene.tweens.add({
      targets: mover,
      x: to.x,
      y: to.y,
      duration: STEP_MS * LEAN,
      ease: "Linear",
      onComplete: () => {
        resolve();
      },
    });
  });
}
