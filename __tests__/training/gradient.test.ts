import { describe, expect, it } from "vitest";
import { luckLead } from "../../scripts/coach/policy-study/netOfLuck";
import { gradientOf } from "../../training/server/spsa";

describe("choosing a training step", () => {
  it("reads how far plus beat minus from their own games, leaving out units with a fault", () => {
    const gradient = gradientOf([
      { unit: 0, points: [1, 0.5, 1, 0.5], excluded: false },
      { unit: 1, points: [0.5, 0.5, 0.5, 0.5], excluded: false },
      { unit: 2, points: [0, 0, 0, 0], excluded: true },
    ]);
    expect(gradient).toEqual({ units: 2, games: 8, change: 0.25, error: 0.25 });
  });

  it("credits a side for its own lucky rolls and for the other side's unlucky ones", () => {
    const worth = { roll: "Worth", rolls: 2, chance: 0.25 };
    const both = [
      { ...worth, side: 0 as const, successes: 0.5 },
      { ...worth, side: 1 as const, successes: 0 },
      { ...worth, side: 0 as const, roll: "Dodge", successes: 2 },
    ];
    expect(luckLead(both, 0)).toBe(0.5);
    expect(luckLead(both, 1)).toBe(-0.5);
  });
});
