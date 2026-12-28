import { expect, it } from "vitest";
import { watchLead } from "../../scripts/coach/clearLead";

function countedOf(gains: readonly (number | null)[]): number {
  const watch = watchLead(gains.length);
  for (const [unit, gain] of gains.entries()) watch.record(unit, gain);
  return watch.counted();
}

const hundred = (even: number | null, odd: number) =>
  Array.from({ length: 50 }, () => [even, odd]).flat();

it("stops at the first look where the lead would survive even games to the end", () => {
  expect(countedOf(hundred(0.5, 0))).toBe(25);
  expect(countedOf(hundred(-0.5, 0))).toBe(25);
  expect(countedOf(hundred(0.5, -0.25))).toBe(65);
});

it("plays everything when neither side leads or the lead comes too late", () => {
  expect(countedOf(hundred(0.5, -0.5))).toBe(100);
  expect(countedOf(hundred(0.5, -0.375))).toBe(100);
});

it("leaves faulty units out of the lead", () => {
  expect(countedOf(hundred(null, 0.5))).toBe(40);
});

it("counts units in seed order, whichever finishes first", () => {
  const watch = watchLead(100);
  const [first = null, ...rest] = hundred(0.5, 0).slice(0, 31);
  const late = rest.map((gain, unit) => watch.record(unit + 1, gain));
  expect(late).not.toContain(true);
  expect(watch.record(0, first)).toBe(true);
  expect(watch.counted()).toBe(25);
});
