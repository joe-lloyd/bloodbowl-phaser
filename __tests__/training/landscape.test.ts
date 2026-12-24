import { describe, expect, it } from "vitest";
import type { Layers } from "../../training/boundary/schemas";
import { bestStep, type Evidence } from "../../training/server/landscape";
import { along, changesOf, drawSigns, moved, unitsOf } from "../../training/server/spsa";

const sevens = "sevens" as const;
const start: Layers = { weights: {}, rosters: {}, gameTypes: {} };
const origin = unitsOf(start, sevens);
const advance = unitsOf(moved(start, { gameType: sevens, steps: { advance: 0.1 } }), sevens).findIndex(
  (value, i) => value !== origin[i]
);

function height(layers: Layers): number {
  const at = unitsOf(layers, sevens).map((value, i) => value - (origin[i] ?? 0));
  return 0.0006 * (at[advance] ?? 0) - 0.0025 * at.reduce((sum, x) => sum + x * x, 0);
}

const pushed = (seed: number, by: number) =>
  moved(start, { gameType: sevens, steps: along(drawSigns(seed), by) });

const rounds: Evidence[] = Array.from({ length: 80 }, (_, seed) => {
  const [from, to] = [pushed(seed, -0.2), pushed(seed, 0.2)];
  return { from, to, gain: height(to) - height(from), error: 0.0001 };
});

describe("learning from every round", () => {
  it("moves the one weight that matters, as far as it pays", () => {
    const { layers, gain } = bestStep(start, sevens, rounds);
    const big = changesOf(start, layers, sevens).filter(({ from, to }) => Math.abs(to / from - 1) > 0.02);
    expect(big).toEqual([{ gameType: sevens, weight: "advance", from: 8, to: 9.02 }]);
    expect(gain).toBeCloseTo(0.000036, 6);
  });

  it("stays put once it stands at the best place", () => {
    const { layers } = bestStep(start, sevens, rounds);
    expect(bestStep(layers, sevens, rounds).gain).toBeCloseTo(0, 6);
  });

  it("steps the other weights when one is switched off", () => {
    const off: Layers = { ...start, gameTypes: { sevens: { lossClock: 0 } } };
    const { layers, gain } = bestStep(off, sevens, rounds);
    expect([layers.gameTypes.sevens?.advance, layers.gameTypes.sevens?.lossClock]).toEqual([8.93, 0]);
    expect(gain).toBeGreaterThan(0);
  });

  it("expects less of a step that a study found worse", () => {
    const promising = [{ from: pushed(1, -0.2), to: pushed(1, 0.2), gain: 0.03, error: 0.006 }];
    const step = bestStep(start, sevens, promising);
    const lost = { from: start, to: step.layers, gain: -0.01, error: 0.004 };
    const again = bestStep(start, sevens, [...promising, lost]);
    expect([step.gain > 0.0025, again.gain < step.gain]).toEqual([true, true]);
  });
});
