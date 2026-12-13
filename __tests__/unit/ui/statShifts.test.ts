import { expect, it } from "vitest";
import { statShifts } from "../../../src/ui/components/TeamBuilder/statHeaders";

const BASE = { MA: 6, ST: 3, AG: 3, PA: 4, AV: 9 };

it.each([
  ["an advance on every stat", { MA: 7, ST: 4, AG: 2, PA: 3, AV: 10 }, ["better", "better", "better", "better", "better"]],
  ["an injury on every stat", { MA: 5, ST: 2, AG: 4, PA: 5, AV: 8 }, ["worse", "worse", "worse", "worse", "worse"]],
  ["no change", BASE, ["same", "same", "same", "same", "same"]],
  ["a position that cannot pass", { ...BASE, PA: 0 }, ["same", "same", "same", "same", "same"]],
])("marks %s against the starting profile", (_, stats, expected) => {
  expect(statShifts(stats, BASE)).toEqual(expected);
});
