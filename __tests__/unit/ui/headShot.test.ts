import { describe, expect, it } from "vitest";
import { findHead, pointedHead } from "../../../src/ui/components/common/headShot";

const SIZE = 100;

type Block = readonly [left: number, top: number, right: number, bottom: number];

function figure(...blocks: Block[]): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (const [left, top, right, bottom] of blocks)
    for (let row = top; row < bottom; row++) for (let column = left; column < right; column++) pixels[(row * SIZE + column) * 4 + 3] = 255;
  return pixels;
}

const BODY: Block = [35, 38, 65, 70];
const LEGS: Block = [38, 70, 62, 96];
const HEAD: Block = [40, 16, 60, 38];

describe("the head in a player's picture", () => {
  it("frames the head of a plain figure in the middle, with room above", () => {
    const { x, y, side } = findHead(figure(HEAD, BODY, LEGS), SIZE);
    expect(x + side / 2).toBeCloseTo(0.5, 1);
    expect(y).toBeLessThan(0.16);
    expect(y + side).toBeGreaterThan(0.38);
  });

  it.each([
    ["raised wings", [4, 2, 20, 30] as const],
    ["a spear at his side", [80, 0, 83, 96] as const],
  ])("looks past %s", (_name, extra) => {
    const plain = findHead(figure(HEAD, BODY, LEGS), SIZE);
    const { y } = findHead(figure(HEAD, BODY, LEGS, extra), SIZE);
    expect(Math.abs(y - plain.y)).toBeLessThan(0.05);
  });

  it("lets a tall plume run out of the top so the face stays in", () => {
    const { y } = findHead(figure([45, 0, 54, 16], HEAD, BODY, LEGS), SIZE);
    expect(y).toBeGreaterThan(0.02);
  });

  it("uses the pointed spot for a creature whose head hangs low", () => {
    expect(pointedHead("woodland_fox")).toMatchObject({ y: 0.36, side: 0.48 });
    expect(pointedHead("human_lineman")).toBeUndefined();
  });
});
