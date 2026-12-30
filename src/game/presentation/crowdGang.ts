import { isOnPitch } from "../rules/pitchSquares";
import { activeLayout } from "../variants/activeMatch";
import type { Facing } from "./playerArt";

interface Square {
  x: number;
  y: number;
}

export const GANG_FACINGS = ["n", "e", "s", "w"] as const satisfies readonly Facing[];
type GangFacing = (typeof GANG_FACINGS)[number];

const RUN = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18] as const;
const CHEER = [0, 3, 6, 9, 12, 15, 18] as const;
const RUN_MS = 560;
const RUN_FRAME_MS = 50;
const CHEER_FRAME_MS = 100;
const FADE_MS = 220;
const LUNGE = 0.3;

interface Spot {
  along: number;
  out: number;
}

interface Thug {
  arrives: number;
  from: Spot;
  stands: Spot;
  toward: Spot;
  move: string;
  starts: number;
  hits: number;
  frames: readonly (readonly [at: number, frame: number])[];
}

export const GANG = {
  elf: {
    arrives: 0,
    from: { along: -1.7, out: 2.8 },
    stands: { along: -0.85, out: 0.15 },
    toward: { along: 1, out: 0 },
    move: "block",
    starts: 560,
    hits: 680,
    frames: [[0, 0], [45, 3], [80, 5], [120, 7], [190, 8], [250, 9], [330, 11], [410, 13], [480, 15]],
  },
  orc: {
    arrives: 230,
    from: { along: 2.6, out: 2.8 },
    stands: { along: 1.75, out: 0.15 },
    toward: { along: -1, out: 0 },
    move: "punch",
    starts: 790,
    hits: 1240,
    frames: [[0, 0], [150, 1], [390, 2], [450, 3], [520, 4], [600, 5], [740, 6], [860, 7]],
  },
  goblin: {
    arrives: 1180,
    from: { along: 0.5, out: 3 },
    stands: { along: 0.25, out: 0.32 },
    toward: { along: 0, out: -1 },
    move: "kick",
    starts: 1740,
    hits: 2020,
    frames: [[0, 0], [90, 1], [220, 2], [280, 3], [330, 4], [400, 5], [560, 6], [680, 7]],
  },
} as const satisfies Record<string, Thug>;

export type ThugName = keyof typeof GANG;
export const THUGS = ["elf", "orc", "goblin"] as const satisfies readonly ThugName[];

const LEAVES_AT = 2900;
export const BRAWL_MS = LEAVES_AT + RUN_MS;
export const TURNS_TO_ORC_AT = GANG.orc.hits - 80;

export const VICTIM = {
  shoved: { along: 0.9, out: 0 },
  punched: { along: 0.25, out: -0.35 },
  kicked: { along: 0.2, out: -0.55 },
} as const satisfies Record<string, Spot>;

export interface CrowdSide {
  outward: Square;
  along: Square;
}

interface ThugPose {
  frame: string;
  offset: Square;
  alpha: number;
}

export function gangFrame(clip: string, facing: Facing, frame: number): string {
  return `${clip}/${facing}/${String(frame)}`;
}

export function gangFrames(name: ThugName): string[] {
  const { move, frames } = GANG[name];
  const clips = [["run", RUN], [move, frames.map(([, frame]) => frame)], ["cheer", CHEER]] as const;
  return GANG_FACINGS.flatMap((facing) =>
    clips.flatMap(([clip, indices]) => indices.map((frame) => gangFrame(clip, facing, frame)))
  );
}

const towardMiddle = (at: number, length: number) => (at < length / 2 ? 1 : -1);

export function crowdSideOf(exitSquare: Square, into: Square): CrowdSide {
  const { cols, rows } = activeLayout();
  return isOnPitch({ x: exitSquare.x, y: into.y })
    ? { outward: { x: Math.sign(into.x - exitSquare.x), y: 0 }, along: { x: 0, y: towardMiddle(into.y, rows) } }
    : { outward: { x: 0, y: Math.sign(into.y - exitSquare.y) }, along: { x: towardMiddle(into.x, cols), y: 0 } };
}

export function squareAt({ outward, along }: CrowdSide, spot: Spot): Square {
  return { x: along.x * spot.along + outward.x * spot.out, y: along.y * spot.along + outward.y * spot.out };
}

export function facingOf(side: CrowdSide, toward: Spot): GangFacing {
  const { x, y } = squareAt(side, toward);
  if (x !== 0) return x > 0 ? "e" : "w";
  return y > 0 ? "s" : "n";
}

const between = (a: Spot, b: Spot, share: number): Spot => ({
  along: a.along + (b.along - a.along) * share,
  out: a.out + (b.out - a.out) * share,
});

const looped = (frames: readonly number[], elapsed: number, frameMs: number) =>
  frames[Math.floor(elapsed / frameMs) % frames.length] ?? 0;

function running(thug: Thug, side: CrowdSide, { elapsed, way }: { elapsed: number; way: "in" | "out" }): ThugPose {
  const share = way === "in" ? elapsed / RUN_MS : 1 - elapsed / RUN_MS;
  const facing = facingOf(side, { along: 0, out: way === "in" ? -1 : 1 });
  return {
    frame: gangFrame("run", facing, looped(RUN, elapsed, RUN_FRAME_MS)),
    offset: squareAt(side, between(thug.from, thug.stands, share)),
    alpha: Math.max(0, Math.min(1, (share * RUN_MS) / FADE_MS)),
  };
}

function acting(thug: Thug, side: CrowdSide, elapsed: number): ThugPose {
  const facing = facingOf(side, thug.toward);
  const since = elapsed - thug.starts;
  const last = thug.frames.at(-1)?.[0] ?? 0;
  const windUp = thug.hits - thug.starts;
  const drive = Math.max(0, 1 - Math.abs(since - windUp) / Math.min(windUp, 240));
  const reach = { along: thug.stands.along + thug.toward.along, out: thug.stands.out + thug.toward.out };
  const cheers = since > last + CHEER_FRAME_MS;
  const frame = thug.frames.findLast(([at]) => at <= since)?.[1] ?? 0;
  return {
    frame: cheers ? gangFrame("cheer", facing, looped(CHEER, since - last, CHEER_FRAME_MS)) : gangFrame(thug.move, facing, frame),
    offset: squareAt(side, between(thug.stands, reach, LUNGE * drive * drive)),
    alpha: 1,
  };
}

export function thugPose(name: ThugName, elapsed: number, side: CrowdSide): ThugPose | null {
  const thug: Thug = GANG[name];
  if (elapsed < thug.arrives) return null;
  if (elapsed < thug.arrives + RUN_MS) return running(thug, side, { elapsed: elapsed - thug.arrives, way: "in" });
  if (elapsed < LEAVES_AT) return acting(thug, side, elapsed);
  return running(thug, side, { elapsed: Math.min(RUN_MS, elapsed - LEAVES_AT), way: "out" });
}
