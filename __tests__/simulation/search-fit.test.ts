import { expect, it } from "vitest";
import { type FitBoard, fitStep, fitTemperature, judge, pickAt, termsOf } from "../../scripts/coach/search-fit/model";

const TRUE_STEP = [0.3, -0.3, 0];

function lcg(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

function syntheticBoard(id: number, random: () => number): FitBoard {
  const options = ["a", "b", "c", "d"].map((key) => ({
    key,
    value: 40 + 20 * random(),
    sens: [40 * (random() - 0.5), 40 * (random() - 0.5), 0],
  }));
  const truth = options.map((o) => o.value + o.sens.reduce((sum, s, j) => sum + s * (TRUE_STEP[j] ?? 0), 0));
  const means = Object.fromEntries(options.map((o, k) => [o.key, (truth[k] ?? 0) / 100]));
  const pairs = options.flatMap((a, i) =>
    options.slice(i + 1).map((b, j) => ({ hi: a.key, lo: b.key, gap: ((truth[i] ?? 0) - (truth[i + 1 + j] ?? 0)) / 100, se: 0.002 }))
  );
  return { id: String(id), seed: id, gameType: "sevens", labels: { means, pairs }, hard: null, options };
}

it("recovers known weights from a teacher's rankings and leaves an unused weight alone", () => {
  const random = lcg(7);
  const boards = Array.from({ length: 160 }, (_, i) => syntheticBoard(i, random));
  const tune = boards.slice(0, 120);
  const heldOut = boards.slice(120);
  const terms = termsOf(tune, "all");
  const step = fitStep({ terms, temperature: fitTemperature(terms), lambda: 0.0001, theta: [0, 0, 0] });
  const agreeing = (at: readonly number[]) => heldOut.filter((b) => judge(b, pickAt(b, at)).regret === 0).length;

  expect(agreeing([0, 0, 0])).toBe(29);
  expect(agreeing(step)).toBe(39);
  const [up, down, unused] = step;
  expect(up).toBeGreaterThan(0.25);
  expect(up).toBeLessThan(0.4);
  expect(down).toBeGreaterThan(-0.4);
  expect(down).toBeLessThan(-0.25);
  expect(unused).toBe(0);
});
