import { expect, it } from "vitest";
import { turnHue } from "../../../src/ui/pad/fields";

it.each([
  { from: "#d22d2d", by: 1, to: "#d2562d" },
  { from: "#d22d2d", by: -1, to: "#d22d56" },
  { from: "#2dd22d", by: 1, to: "#2dd256" },
  { from: "#2d2dd2", by: 1, to: "#562dd2" },
  { from: "#808080", by: 1, to: "#d2562d" },
] as const)("turns $from by $by to $to", ({ from, by, to }) => {
  expect(turnHue(from, by)).toBe(to);
});

it("comes back to the first colour after a full turn", () => {
  let colour = "#d22d2d";
  for (let step = 0; step < 24; step++) colour = turnHue(colour, 1);
  expect(colour).toBe("#d22d2d");
});
