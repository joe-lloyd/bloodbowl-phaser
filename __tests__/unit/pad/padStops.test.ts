import { describe, expect, it } from "vitest";
import { nextSquare, nextStop } from "../../../src/scenes/padStops";

const onPitch = ({ x, y }: { x: number; y: number }) => x >= 0 && x < 20 && y >= 0 && y < 11;

describe("moving the marker on the pitch", () => {
  it.each([
    { push: "right", heading: { x: 1, y: 0 }, square: { x: 6, y: 4 } },
    { push: "left", heading: { x: -1, y: 0 }, square: { x: 4, y: 6 } },
    { push: "up", heading: { x: 0, y: -1 }, square: { x: 4, y: 4 } },
    { push: "down", heading: { x: 0, y: 1 }, square: { x: 6, y: 6 } },
    { push: "down and right", heading: { x: 1, y: 1 }, square: { x: 6, y: 5 } },
    { push: "up and right", heading: { x: 1, y: -1 }, square: { x: 5, y: 4 } },
    { push: "down and left", heading: { x: -1, y: 1 }, square: { x: 5, y: 6 } },
    { push: "up and left", heading: { x: -1, y: -1 }, square: { x: 4, y: 5 } },
  ] as const)("goes $push on the screen", ({ heading, square }) => {
    expect(nextSquare({ x: 5, y: 5 }, heading, onPitch)).toEqual(square);
  });

  it.each([
    { edge: "slides along the touchline", from: { x: 5, y: 0 }, heading: { x: 1, y: 0 }, square: { x: 6, y: 0 } },
    { edge: "leaves over the touchline", from: { x: 5, y: 0 }, heading: { x: 1, y: -1 }, square: null },
    { edge: "stops in the corner", from: { x: 0, y: 0 }, heading: { x: 0, y: -1 }, square: null },
  ] as const)("$edge", ({ from, heading, square }) => {
    expect(nextSquare(from, heading, onPitch)).toEqual(square);
  });
});

describe("moving the marker off the pitch", () => {
  const stops = [
    { name: "beside", at: { x: 50, y: 25 } },
    { name: "far beside", at: { x: 100, y: 50 } },
    { name: "level", at: { x: 100, y: 0 } },
    { name: "below", at: { x: 0, y: 50 } },
  ];

  it.each([
    { heading: { x: 1, y: 1 }, name: "beside" },
    { heading: { x: 1, y: 0 }, name: "level" },
    { heading: { x: 0, y: 1 }, name: "below" },
    { heading: { x: -1, y: 0 }, name: undefined },
  ] as const)("finds the player on the bench that way", ({ heading, name }) => {
    expect(nextStop({ x: 0, y: 0 }, heading, stops)?.name).toBe(name);
  });
});
