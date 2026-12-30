import { frameName, type Facing, type ModelArt } from "./playerArt";

export interface PushBody {
  art: ModelArt;
  facing: Facing;
  posed: boolean;
}

export type StaggerEnd = "status" | "standing" | "felled";

export const BARGE_MS = 520;
export const BARGE_CONTACT_MS = 290;
export const STAGGER_MS = 460;
export const KNOCK_MS = 640;
export const CHAIN_PUSH_DELAY_MS = BARGE_CONTACT_MS + 130;

export const KNOCK_LAND_MS = 340;
const KNOCK_LANDED = 0.4;
const RECOIL = 0.2;

const BARGE_REACH = 0.42;
const WIND_UP_MS = 150;
const HOLD_UNTIL_MS = 370;
const BARGE_FRAMES = [0, 80, 150, 220, 290, 380];
const STAGGER_FRAMES = [0, 60, 150, 250, 340, 410];

function frameAt(starts: readonly number[], elapsed: number): number {
  return Math.max(0, starts.filter((at) => elapsed >= at).length - 1);
}

export function bargeFrame(body: PushBody, elapsed: number): string {
  if (body.posed) return frameName("barge", body.facing, frameAt(BARGE_FRAMES, elapsed));
  const last = body.art.animations.block - 1;
  return frameName("block", body.facing, Math.round((last * Math.min(elapsed, BARGE_MS)) / BARGE_MS));
}

export function bargeReach(elapsed: number): number {
  if (elapsed < WIND_UP_MS) return -0.08 * Math.sin((elapsed / WIND_UP_MS) * (Math.PI / 2));
  if (elapsed < BARGE_CONTACT_MS) {
    const drive = (elapsed - WIND_UP_MS) / (BARGE_CONTACT_MS - WIND_UP_MS);
    return -0.08 + (BARGE_REACH + 0.08) * drive * drive;
  }
  if (elapsed < HOLD_UNTIL_MS) return BARGE_REACH;
  const back = Math.min(1, (elapsed - HOLD_UNTIL_MS) / (BARGE_MS - HOLD_UNTIL_MS));
  return BARGE_REACH * (1 - back * back * (3 - 2 * back));
}

export function staggerFrame(body: PushBody, elapsed: number): string {
  if (body.posed) return frameName("stagger", body.facing, frameAt(STAGGER_FRAMES, elapsed));
  const reel = Math.sin(Math.PI * Math.min(1, elapsed / STAGGER_MS));
  return frameName("fall", body.facing, Math.round(RECOIL * (body.art.animations.fall - 1) * reel));
}

export function knockFrame(facing: Facing, elapsed: number, frames: number): string {
  const falling = Math.min(elapsed, KNOCK_LAND_MS) / KNOCK_LAND_MS;
  const settling = Math.max(0, elapsed - KNOCK_LAND_MS) / (KNOCK_MS - KNOCK_LAND_MS);
  const phase = falling * KNOCK_LANDED + settling * (1 - KNOCK_LANDED);
  return frameName("fall", facing, Math.min(frames - 1, 1 + Math.floor(phase * (frames - 1))));
}

export function staggerProgress(t: number): number {
  return 1 - (1 - Math.min(1, t)) ** 2.2;
}
