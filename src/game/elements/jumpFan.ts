import Phaser from "phaser";
import { prefersReducedMotion } from "../presentation/motion";
import { gridToPixel, type GridPosition } from "./GridUtils";

const DASH = 14;
const GAP = 10;
const TAKEOFF_LIFT = 6;
const ARC_HEIGHT = 34;
const MARCH_START = 0.3;
const MARCH_PERIOD_MS = 700;

interface DashStyle {
  color: number;
  width: number;
  alpha: number;
}

export function jumpArc(from: GridPosition, to: GridPosition): Phaser.Curves.QuadraticBezier {
  const a = gridToPixel(from.x, from.y);
  const b = gridToPixel(to.x, to.y);
  const start = new Phaser.Math.Vector2(a.x, a.y - TAKEOFF_LIFT);
  const end = new Phaser.Math.Vector2(b.x, b.y);
  const control = new Phaser.Math.Vector2(
    (start.x + end.x) / 2,
    (start.y + end.y) / 2 - 2 * ARC_HEIGHT
  );
  return new Phaser.Curves.QuadraticBezier(start, control, end);
}

function strokeDashes(
  graphics: Phaser.GameObjects.Graphics,
  curve: Phaser.Curves.Curve,
  span: { from: number; phase: number }
): void {
  const length = curve.getLength();
  const first = span.from * length;
  for (let s = first + span.phase - (DASH + GAP); s < length; s += DASH + GAP) {
    const a = Math.max(s, first);
    const b = Math.min(s + DASH, length);
    if (b <= a) continue;
    const p = curve.getPointAt(a / length);
    const q = curve.getPointAt(b / length);
    graphics.lineBetween(p.x, p.y, q.x, q.y);
  }
}

interface DashedArc {
  curve: Phaser.Curves.Curve;
  style: DashStyle;
  from?: number;
  phase?: number;
}

export function strokeDashedArc(
  graphics: Phaser.GameObjects.Graphics,
  arc: DashedArc
): void {
  const { curve, style } = arc;
  const span = { from: arc.from ?? 0, phase: arc.phase ?? 0 };
  graphics.lineStyle(style.width + 3, 0x0b0b0b, style.alpha * 0.55);
  strokeDashes(graphics, curve, span);
  graphics.lineStyle(style.width, style.color, style.alpha);
  strokeDashes(graphics, curve, span);
}

export function marchDashedArc(
  scene: Phaser.Scene,
  graphics: Phaser.GameObjects.Graphics,
  curve: Phaser.Curves.Curve
): void {
  const style = { color: 0xffffff, width: 5, alpha: 1 };
  const draw = (phase: number) => {
    graphics.clear();
    strokeDashedArc(graphics, { curve, style, from: MARCH_START, phase });
  };
  draw(0);
  if (prefersReducedMotion()) return;
  const tween = scene.tweens.addCounter({
    from: 0,
    to: DASH + GAP,
    duration: MARCH_PERIOD_MS,
    repeat: -1,
    onUpdate: (counter) => {
      draw(counter.getValue() ?? 0);
    },
  });
  graphics.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween.stop();
  });
}
