import Phaser from "phaser";
import type { BallTrail } from "./BallTrail";

const SINE_OUT = "Sine.easeOut";
const SINE_IN_OUT = "Sine.easeInOut";

type Container = Phaser.GameObjects.Container;

export function throwGesture(figure: Container, dir: number): void {
  figure.scene.tweens.chain({
    targets: figure,
    tweens: [
      { angle: dir * 16, duration: 130, ease: SINE_OUT },
      { angle: 0, duration: 220, ease: SINE_IN_OUT },
    ],
  });
}

export function kickGesture(figure: Container, dir: number): void {
  figure.scene.tweens.chain({
    targets: figure,
    tweens: [
      { angle: -dir * 8, duration: 90, ease: SINE_OUT },
      { angle: dir * 20, duration: 110, ease: "Back.easeOut" },
      { angle: 0, duration: 200, ease: SINE_IN_OUT },
    ],
  });
}

export function tumbleTo(
  body: { mover: Container; figure: Container; trail: BallTrail; centre: number },
  dest: { x: number; y: number }
): Promise<void> {
  const { mover, figure, trail, centre } = body;
  const from = { x: mover.x, y: mover.y };
  const apex = Phaser.Math.Clamp(Math.hypot(dest.x - from.x, dest.y - from.y) * 0.4, 30, 70);
  trail.startFlight(from.x, from.y + centre);
  return new Promise((resolve) => {
    mover.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 650,
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 0;
        const rotation = 2 * Math.PI * t;
        const lift = -4 * apex * t * (1 - t);
        mover.setPosition(Phaser.Math.Linear(from.x, dest.x, t), Phaser.Math.Linear(from.y, dest.y, t));
        figure.setRotation(rotation).setPosition(centre * Math.sin(rotation), lift + centre * (1 - Math.cos(rotation)));
        trail.addPoint(mover.x, mover.y + lift + centre);
      },
      onComplete: () => {
        trail.endFlight();
        figure.setRotation(0).setPosition(0, 0);
        resolve();
      },
    });
  });
}
