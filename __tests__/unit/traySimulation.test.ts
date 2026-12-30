import { describe, expect, it } from "vitest";
import { readTrajectory } from "../../src/ui/dice/traySimulation";

describe("Rust dice tray playback", () => {
  it("keeps face indices separate from poses and merges close impacts for each die", () => {
    const data = Float64Array.of(
      -3, 2, 0, 0, 0, 0, 1, 0.3,
      -3, 3, 1, 0, 1, 0, 0, 0,
      -2, 1, 0, 1, 0, 0, 0, 0.8,
      -2, 2, 1, 0, 0, 1, 0, 0.5,
      -1, 0.5, 0, 0, 0, 0, 1, 0.4,
      -1, 1, 1, 0, 1, 0, 0, 0,
      2, 7
    );
    const { frames, impacts, ups } = readTrajectory(data, 2);
    expect(frames).toHaveLength(3);
    expect(frames.at(-1)).toEqual([[-1, 0.5, 0, 0, 0, 0, 1], [-1, 1, 1, 0, 1, 0, 0]]);
    expect(ups).toEqual([2, 7]);
    expect(impacts).toEqual([
      { frame: 0, die: 0, strength: 0.8 },
      { frame: 1, die: 1, strength: 0.5 },
      { frame: 2, die: 0, strength: 0.4 },
    ]);
  });

  it("rejects a partial frame before animation starts", () => {
    expect(() => readTrajectory(new Float64Array(8), 1)).toThrow("Invalid dice trajectory");
  });
});
