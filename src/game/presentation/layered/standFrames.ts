export const STAND_LAYER = "stand";

const FACINGS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"] as const;

interface Lying {
  readonly from: number;
  readonly last: number;
}

function lyingIn(fallFrames: number): Lying {
  return { from: Math.floor(fallFrames / 2), last: fallFrames - 1 };
}

export function standFrames(fallFrames: number): string[] {
  const { last } = lyingIn(fallFrames);
  return FACINGS.flatMap((facing) => [`idle/${facing}/0`, `fall/${facing}/${String(last)}`]);
}

export function standFrameFor(name: string, fallFrames: number): string {
  const [clip, facing = "s", index] = name.split("/", 3);
  const { from, last } = lyingIn(fallFrames);
  return clip === "fall" && Number(index) >= from ? `fall/${facing}/${String(last)}` : `idle/${facing}/0`;
}
