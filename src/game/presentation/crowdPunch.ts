import { isOnPitch } from "../rules/pitchSquares";
import type { Facing } from "./playerArt";

interface Square {
  x: number;
  y: number;
}

export const CROWD_ORC_FACINGS = ["n", "e", "s", "w"] as const satisfies readonly Facing[];
type OrcFacing = (typeof CROWD_ORC_FACINGS)[number];

export const CROWD_ORC_CLIPS = {
  run: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18],
  block: [0, 3, 5, 6, 7, 8, 9, 10, 12, 14],
  cheer: [0, 3, 6, 9, 12, 15, 18],
} as const;

const RUN_MS = 560;
const PUNCH_MS = 460;
const CHEER_MS = 800;
const HIT_AFTER_MS = 200;
const FADE_MS = 220;
const RUN_FRAME_MS = 50;

const START = 3;
const REACH = 0.8;
const LUNGE = 0.3;

export const CROWD_TURN_MS = RUN_MS - 140;
export const CROWD_HIT_MS = RUN_MS + HIT_AFTER_MS;
export const CROWD_PUNCH_MS = RUN_MS + PUNCH_MS + CHEER_MS + RUN_MS;

export interface CrowdSide {
  outward: Square;
  toCrowd: OrcFacing;
  toPitch: OrcFacing;
}

export interface OrcPose {
  frame: string;
  distance: number;
  alpha: number;
}

export function crowdOrcFrame(clip: string, facing: Facing, frame: number): string {
  return `${clip}/${facing}/${String(frame)}`;
}

export function crowdSideOf(exitSquare: Square, into: Square): CrowdSide {
  if (isOnPitch({ x: exitSquare.x, y: into.y })) {
    const x = Math.sign(into.x - exitSquare.x);
    return x < 0
      ? { outward: { x, y: 0 }, toCrowd: "w", toPitch: "e" }
      : { outward: { x, y: 0 }, toCrowd: "e", toPitch: "w" };
  }
  const y = Math.sign(into.y - exitSquare.y);
  return y < 0
    ? { outward: { x: 0, y }, toCrowd: "n", toPitch: "s" }
    : { outward: { x: 0, y }, toCrowd: "s", toPitch: "n" };
}

function frameOf(clip: keyof typeof CROWD_ORC_CLIPS, facing: OrcFacing, progress: number): string {
  const frames = CROWD_ORC_CLIPS[clip];
  const index = Math.min(frames.length - 1, Math.floor(progress * frames.length));
  return crowdOrcFrame(clip, facing, frames[index] ?? 0);
}

const stride = (elapsed: number) => (elapsed / (RUN_FRAME_MS * CROWD_ORC_CLIPS.run.length)) % 1;

function punchReach(elapsed: number): number {
  const drive = elapsed < HIT_AFTER_MS ? elapsed / HIT_AFTER_MS : 1 - (elapsed - HIT_AFTER_MS) / (PUNCH_MS - HIT_AFTER_MS);
  return REACH - LUNGE * drive * drive;
}

export function orcPose(elapsed: number, { toCrowd, toPitch }: CrowdSide): OrcPose {
  if (elapsed < RUN_MS) {
    return {
      frame: frameOf("run", toPitch, stride(elapsed)),
      distance: START + (REACH - START) * (elapsed / RUN_MS),
      alpha: Math.min(1, elapsed / FADE_MS),
    };
  }
  const punching = elapsed - RUN_MS;
  if (punching < PUNCH_MS) return { frame: frameOf("block", toPitch, punching / PUNCH_MS), distance: punchReach(punching), alpha: 1 };
  const cheering = punching - PUNCH_MS;
  if (cheering < CHEER_MS) return { frame: frameOf("cheer", toPitch, cheering / CHEER_MS), distance: REACH, alpha: 1 };
  const leaving = Math.min(RUN_MS, cheering - CHEER_MS);
  return {
    frame: frameOf("run", toCrowd, stride(leaving)),
    distance: REACH + (START - REACH) * (leaving / RUN_MS),
    alpha: Math.min(1, (RUN_MS - leaving) / FADE_MS),
  };
}
