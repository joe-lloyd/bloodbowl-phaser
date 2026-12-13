import { describe, expect, it } from "vitest";
import { budgetTextureScale, lookTextureScale } from "../../../src/game/presentation/screenPixels";

describe("look texture scale", () => {
  it.each([
    { screen: "2x desktop", ratio: 2, phone: false, scale: 1 },
    { screen: "1.5x laptop", ratio: 1.5, phone: false, scale: 0.75 },
    { screen: "1x desktop", ratio: 1, phone: false, scale: 0.5 },
    { screen: "2x phone", ratio: 2, phone: true, scale: 0.625 },
  ])("cuts density-2 art at $scale on a $screen", ({ ratio, phone, scale }) => {
    expect(lookTextureScale({ ratio, phone, density: 2 })).toBe(scale);
  });

  it.each([
    { match: "fits the budget", bytes: 400e6, scale: 1 },
    { match: "is 1.5 times the budget", bytes: 768e6, scale: 0.75 },
    { match: "is ten times the budget", bytes: 5120e6, scale: 0.5 },
  ])("keeps the screen's scale or the largest step that fits when the match $match", ({ bytes, scale }) => {
    expect(budgetTextureScale({ ceiling: 1, bytes, budget: 512e6 })).toBe(scale);
  });
});
