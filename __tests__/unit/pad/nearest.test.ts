import { expect, it } from "vitest";
import { nearestBox } from "../../../src/ui/pad/nearest";

const box = (left: number, top: number, width = 100) => ({
  left,
  top,
  right: left + width,
  bottom: top + 40,
});

const LEFT = { x: -1, y: 0 } as const;
const RIGHT = { x: 1, y: 0 } as const;
const UP = { x: 0, y: -1 } as const;
const DOWN = { x: 0, y: 1 } as const;

it.each([
  { case: "the next row", from: box(0, 0), boxes: [box(0, 100), box(0, 50)], heading: DOWN, index: 1 },
  { case: "a wide button under a small one", from: box(200, 0, 40), boxes: [box(0, 60, 300)], heading: DOWN, index: 0 },
  { case: "the button beside it, not the closer one below", from: box(0, 0), boxes: [box(20, 45), box(220, 0)], heading: RIGHT, index: 1 },
  { case: "nothing past the last button", from: box(0, 50), boxes: [box(0, 0)], heading: DOWN, index: null },
  { case: "the row above", from: box(0, 50), boxes: [box(0, 0), box(0, 100)], heading: UP, index: 0 },
  { case: "nothing to the left", from: box(0, 50), boxes: [box(0, 0), box(150, 50)], heading: LEFT, index: null },
])("goes to $case", ({ from, boxes, heading, index }) => {
  expect(nearestBox(from, boxes, heading)).toBe(index);
});
