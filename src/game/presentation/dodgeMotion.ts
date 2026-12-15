import { DODGE_CLIPS } from "../../boundary/layeredArt";
import { facingForStep, frameName, type Facing, type ModelArt } from "./playerArt";

interface Point {
  x: number;
  y: number;
}

export interface DodgeMotion {
  duration: number;
  failed: boolean;
  marker: Point | undefined;
}

interface Body {
  art: ModelArt;
  smooth: boolean;
  facing: Facing;
}

export const CONTACT_MS = 190;
export const SWING_MS = 490;
const FALL_TIMES = [72, 120, 163, 205, 252, 304, 371];

export function dodgeDuration(failed: boolean, height: number): number {
  const weight = Math.max(0.87, Math.min(1.19, height / 50));
  return failed ? CONTACT_MS + 490 * weight : 510;
}

export function dodgeEase(motion: DodgeMotion): (t: number) => number {
  const contact = CONTACT_MS / motion.duration;
  return (t) => {
    if (t <= contact) return 0.16 * (t / contact) ** 2;
    const slide = (t - contact) / (1 - contact);
    return motion.failed ? 1 - 0.84 * (1 - slide) ** 1.65 : 0.16 + 0.84 * slide;
  };
}

export function spillFacing(from: Point, to: Point, body: Body): Facing {
  const sign = body.smooth ? 1 : -1;
  return facingForStep(sign * (to.x - from.x), sign * (to.y - from.y)) ?? body.facing;
}

function runFrame(body: Body, phase: number): string {
  const count = body.art.animations.run;
  return frameName("run", body.facing, Math.floor(phase * count) % count);
}

function slipFrame(body: Body, phase: number): string {
  const index = Math.floor(phase * 10) - 1;
  if (!body.smooth || index < 0 || index >= DODGE_CLIPS.dodge) return runFrame(body, phase);
  return frameName("dodge", body.facing, index);
}

export function dodgeFrame(body: Body, motion: DodgeMotion, elapsed: number): string {
  if (!motion.failed) return slipFrame(body, elapsed / motion.duration);
  const fall = (490 * (elapsed - CONTACT_MS)) / (motion.duration - CONTACT_MS);
  if (fall < 25) return runFrame(body, (elapsed / CONTACT_MS) * 0.26);
  const index = FALL_TIMES.filter((at) => fall >= at).length;
  if (body.smooth) return frameName("spill", body.facing, index);
  const last = body.art.animations.fall - 1;
  return frameName("fall", body.facing, Math.round(last * (0.32 + (0.68 * index) / 7)));
}

export function swingFrame(body: Body, elapsed: number): string {
  const index = Math.floor((elapsed - 130) / 45);
  if (body.smooth && index >= 0 && index < DODGE_CLIPS.swing) return frameName("swing", body.facing, index);
  const last = body.art.animations.block - 1;
  return frameName("block", body.facing, Math.round(last * elapsed / SWING_MS));
}

export function swingReach(elapsed: number): number {
  const peak = elapsed < CONTACT_MS ? elapsed / CONTACT_MS : (SWING_MS - elapsed) / (SWING_MS - CONTACT_MS);
  return Math.sin(peak * Math.PI / 2) ** 2;
}
