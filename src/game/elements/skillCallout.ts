import type Phaser from "phaser";
import type { SkillOutcome } from "../../types/gameEvents/match";
import { prefersReducedMotion } from "../presentation/motion";

const COLOR: Record<SkillOutcome, string> = {
  passed: "#f5c542",
  failed: "#e0453a",
  used: "#a97be0",
};
const HOLD_MS: Record<SkillOutcome, number> = { passed: 1100, failed: 1800, used: 1500 };
const DEPTH = 20_000;
const FONT_PX = 36;
const MIN_SCREEN_PX = 22;
const TEXT_HEIGHT = 50;
const ABOVE_HEAD = 22;
const BELOW_FEET = 10;
const STACK_GAP = 40;
const FADE_MS = 300;
const EASE_IN = "Quad.easeIn";
const EASE_OUT = "Quad.easeOut";

type Pose = Partial<Pick<Phaser.GameObjects.Text, "y" | "scaleX" | "scaleY" | "angle">>;
type Step = Omit<Phaser.Types.Tweens.TweenBuilderConfig, "targets">;

interface Point {
  x: number;
  y: number;
}

export interface CalloutSpot {
  head: Point;
  feet: Point;
  zoom: number;
  topEdge: number;
  stacked: number;
}

interface Placement {
  x: number;
  y: number;
  scale: number;
  below: boolean;
}

const ENTER: Record<SkillOutcome, { from: Pose; steps: Step[] }> = {
  passed: {
    from: { y: 6, scaleX: 0.92, scaleY: 0.92 },
    steps: [
      { alpha: 1, y: -13, scaleX: 1, scaleY: 1, duration: 120, ease: "Cubic.easeOut" },
      { y: 0, duration: 130, ease: EASE_IN },
      { y: -3, duration: 110, ease: EASE_OUT },
    ],
  },
  failed: {
    from: { y: -24 },
    steps: [
      { alpha: 1, y: 0, duration: 145, ease: EASE_IN },
      ...[-5, 5, -3, 2, 0].map((x) => ({ x, duration: 50, ease: "Linear" })),
    ],
  },
  used: {
    from: { scaleX: 0.62, scaleY: 0.62, angle: -6 },
    steps: [
      { alpha: 1, scaleX: 1.1, scaleY: 1.1, angle: -2, duration: 130, ease: "Cubic.easeOut" },
      { scaleX: 1, scaleY: 1, angle: 0, duration: 110, ease: "Sine.easeInOut" },
    ],
  },
};

function holdAndLeave(outcome: SkillOutcome): Step[] {
  const sinks = outcome === "failed";
  return [
    { y: sinks ? 0 : -10, duration: HOLD_MS[outcome], ease: "Sine.easeInOut" },
    { alpha: 0, y: sinks ? 10 : -24, duration: FADE_MS, ease: EASE_IN },
  ];
}

function steady(outcome: SkillOutcome): Step[] {
  return [
    { alpha: 1, duration: 120 },
    { alpha: 1, duration: HOLD_MS[outcome] },
    { alpha: 0, duration: FADE_MS },
  ];
}

function place({ head, feet, zoom, topEdge, stacked }: CalloutSpot): Placement {
  const scale = Math.max(1, MIN_SCREEN_PX / (FONT_PX * zoom));
  const lift = stacked * STACK_GAP * scale;
  const above = head.y - ABOVE_HEAD * scale - lift;
  if (above - TEXT_HEIGHT * scale >= topEdge) return { x: head.x, y: above, scale, below: false };
  return { x: feet.x, y: feet.y + BELOW_FEET * scale + lift, scale, below: true };
}

export function floatSkillCallout(
  scene: Phaser.Scene,
  spot: CalloutSpot,
  callout: { skill: string; outcome: SkillOutcome }
): Promise<void> {
  const at = place(spot);
  const holder = scene.add.container(at.x, at.y).setScale(at.scale).setDepth(DEPTH);
  const text = scene.add
    .text(0, 0, callout.skill.toUpperCase(), {
      fontFamily: "Anton, Impact, sans-serif",
      fontSize: `${String(FONT_PX)}px`,
      color: COLOR[callout.outcome],
      stroke: "#0c0d10",
      strokeThickness: 6,
      shadow: { offsetX: 0, offsetY: 4, color: "#0c0d10", blur: 0, stroke: true, fill: true },
    })
    .setResolution(Math.min(4, 2 * at.scale))
    .setOrigin(0.5, at.below ? 0 : 1)
    .setAlpha(0);
  holder.add(text);
  const reduced = prefersReducedMotion();
  const enter = reduced ? { from: {}, steps: [] } : ENTER[callout.outcome];
  Object.assign(text, enter.from);
  const steps = reduced ? steady(callout.outcome) : [...enter.steps, ...holdAndLeave(callout.outcome)];
  return new Promise((resolve) => {
    scene.tweens.chain({
      targets: text,
      tweens: steps,
      onComplete: () => {
        holder.destroy();
        resolve();
      },
    });
  });
}
