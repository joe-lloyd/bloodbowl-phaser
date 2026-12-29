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
  { case: "the card beside it, not the button on this one", from: box(0, 0, 300), boxes: [box(250, 0, 40), box(320, 0, 300)], heading: RIGHT, index: 1 },
  { case: "the button on the last card, not one off to the side", from: box(0, 100, 300), boxes: [box(250, 100, 40), box(400, 0)], heading: RIGHT, index: 0 },
  { case: "one off to the side when that is all there is", from: box(0, 100, 300), boxes: [box(400, 0)], heading: RIGHT, index: 0 },
  { case: "the card from the button on it", from: box(250, 0, 40), boxes: [box(0, 0, 300)], heading: LEFT, index: 0 },
  { case: "the card below, not a tall one beside it", from: { left: 338, top: 42, right: 455, bottom: 123 }, boxes: [{ left: 61, top: 42, right: 331, bottom: 210 }, { left: 338, top: 130, right: 455, bottom: 210 }], heading: DOWN, index: 1 },
  { case: "the big card right beside it, not a small link above", from: { left: 338, top: 42, right: 455, bottom: 123 }, boxes: [{ left: 231, top: 0, right: 255, bottom: 29 }, { left: 61, top: 42, right: 331, bottom: 210 }], heading: LEFT, index: 1 },
  { case: "the button straight below, not the first of the row", from: box(200, 0), boxes: [box(120, 60), box(200, 60)], heading: DOWN, index: 1 },
  { case: "a tall card beside it from the side", from: { left: 338, top: 130, right: 455, bottom: 210 }, boxes: [{ left: 61, top: 42, right: 331, bottom: 210 }], heading: LEFT, index: 0 },
  { case: "nothing to the left", from: box(0, 50), boxes: [box(0, 0), box(150, 50)], heading: LEFT, index: null },
])("goes to $case", ({ from, boxes, heading, index }) => {
  expect(nearestBox(from, boxes, heading)).toBe(index);
});
