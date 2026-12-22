import { expect, it } from "vitest";
import { groundShift, turfOffset, type Landing } from "../../../src/game/presentation/groundContact";

const slide: Landing = { centre: [0, 100], share: [0, 0.5, 1] };

it.each([
  { name: "standing", degrees: 0, index: 0, x: 0, y: 0 },
  { name: "half way down", degrees: 0, index: 1, x: 0, y: -6.25 },
  { name: "held, facing south-east", degrees: 0, index: 2, x: 0, y: -12.5 },
  { name: "held, facing north-east", degrees: 90, index: 2, x: -25, y: 0 },
  { name: "held, facing north-west", degrees: 180, index: 2, x: 0, y: 12.5 },
])("slides a landing along the tilted turf: $name", ({ degrees, index, x, y }) => {
  const offset = turfOffset(slide, degrees, index);
  expect(offset.x).toBeCloseTo(x);
  expect(offset.y).toBeCloseTo(y);
});

it("adds the turn a spill makes to the facing", () => {
  expect(turfOffset({ ...slide, yaw: [0, 0, 90] }, 0, 2).x).toBeCloseTo(-25);
});

it("centres a lying Orc Troll and leaves him alone when he stands, runs or has no such facing", () => {
  const lying = groundShift("troll/m", "fall/se/15");
  expect(lying.x).toBeCloseTo(-7.53, 1);
  expect(lying.y).toBeCloseTo(11.23, 1);
  for (const frame of ["idle/se/0", "run/e/3", "fall/se/0", "fall/up/15"]) {
    const { x, y } = groundShift("troll/m", frame);
    expect(Math.abs(x) + Math.abs(y)).toBe(0);
  }
});
