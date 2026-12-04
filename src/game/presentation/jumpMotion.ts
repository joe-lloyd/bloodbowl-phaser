import { SkillType, hasSkill, type Skill } from "../../types/Skills";

export type JumpStyle = "hop" | "leap" | "pogo";

export interface JumpPose {
  progress: number;
  lift: number;
  squash: number;
  tilt: number;
  airborne: boolean;
}

interface Bounce {
  from: number;
  to: number;
  apex: number;
  ms: number;
}

interface Motion {
  crouchMs: number;
  bounces: Bounce[];
  landMs: number;
  tilt: number;
}

const MOTIONS: Record<JumpStyle, Motion> = {
  hop: { crouchMs: 120, bounces: [{ from: 0, to: 1, apex: 28, ms: 450 }], landMs: 120, tilt: 4 },
  leap: { crouchMs: 120, bounces: [{ from: 0, to: 1, apex: 47, ms: 550 }], landMs: 120, tilt: 12 },
  pogo: {
    crouchMs: 0,
    bounces: [
      { from: 0, to: 0, apex: 11, ms: 170 },
      { from: 0, to: 0, apex: 14, ms: 190 },
      { from: 0, to: 1, apex: 40, ms: 500 },
      { from: 1, to: 1, apex: 9, ms: 160 },
    ],
    landMs: 120,
    tilt: 0,
  },
};

const ease = (t: number): number => 0.5 - Math.cos(Math.PI * t) / 2;
const arch = (t: number): number => Math.sin(Math.PI * t);

export function jumpStyleOf(skills: Skill[]): JumpStyle {
  if (hasSkill(skills, SkillType.POGO)) return "pogo";
  if (hasSkill(skills, SkillType.LEAP)) return "leap";
  return "hop";
}

export function jumpDuration(style: JumpStyle): number {
  const motion = MOTIONS[style];
  return motion.crouchMs + motion.bounces.reduce((sum, b) => sum + b.ms, 0) + motion.landMs;
}

function bouncePose(bounce: Bounce, t: number, tilt: number): JumpPose {
  const contact = t < 0.12 || t > 0.88 ? 1 : 0;
  return {
    progress: bounce.from + (bounce.to - bounce.from) * ease(t),
    lift: 4 * bounce.apex * t * (1 - t),
    squash: bounce.apex < 20 ? contact * 0.8 : 0,
    tilt: tilt * arch(t),
    airborne: bounce.apex >= 20,
  };
}

export function jumpPose(style: JumpStyle, elapsedMs: number): JumpPose {
  const motion = MOTIONS[style];
  const still = { lift: 0, tilt: 0, airborne: false };
  if (elapsedMs < motion.crouchMs)
    return { ...still, progress: 0, squash: arch(elapsedMs / motion.crouchMs) };
  let t = elapsedMs - motion.crouchMs;
  for (const bounce of motion.bounces) {
    if (t < bounce.ms) return bouncePose(bounce, t / bounce.ms, motion.tilt);
    t -= bounce.ms;
  }
  return { ...still, progress: 1, squash: arch(Math.min(1, t / motion.landMs)) * 1.1 };
}
