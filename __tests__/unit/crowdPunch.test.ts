import { describe, expect, it } from "vitest";
import { CROWD_HIT_MS, CROWD_PUNCH_MS, crowdSideOf, orcPose } from "../../src/game/presentation/crowdPunch";

describe("the orc in the crowd", () => {
  it.each([
    { edge: "the top sideline", exit: { x: 9, y: 0 }, into: { x: 10, y: -1 }, outward: { x: 0, y: -1 }, toCrowd: "n", toPitch: "s" },
    { edge: "the bottom sideline", exit: { x: 9, y: 10 }, into: { x: 9, y: 11 }, outward: { x: 0, y: 1 }, toCrowd: "s", toPitch: "n" },
    { edge: "the left end", exit: { x: 0, y: 5 }, into: { x: -1, y: 6 }, outward: { x: -1, y: 0 }, toCrowd: "w", toPitch: "e" },
    { edge: "the right end", exit: { x: 19, y: 5 }, into: { x: 20, y: 5 }, outward: { x: 1, y: 0 }, toCrowd: "e", toPitch: "w" },
  ])("comes in over $edge, square to it", ({ exit, into, outward, toCrowd, toPitch }) => {
    expect(crowdSideOf(exit, into)).toEqual({ outward, toCrowd, toPitch });
  });

  it("runs in from the crowd, is closest when the punch lands, and is gone at the end", () => {
    const side = crowdSideOf({ x: 9, y: 0 }, { x: 9, y: -1 });

    expect(orcPose(0, side)).toEqual({ frame: "run/s/0", distance: 3, alpha: 0 });
    const hit = orcPose(CROWD_HIT_MS, side);
    expect(hit.frame).toBe("block/s/7");
    expect(hit.distance).toBeCloseTo(0.5);
    for (let elapsed = 0; elapsed <= CROWD_PUNCH_MS; elapsed += 20)
      expect(orcPose(elapsed, side).distance).toBeGreaterThanOrEqual(hit.distance);
    expect(orcPose(CROWD_PUNCH_MS, side)).toMatchObject({ distance: 3, alpha: 0 });
    expect(orcPose(CROWD_PUNCH_MS - 100, side).frame).toMatch(/^run\/n\//);
  });
});
