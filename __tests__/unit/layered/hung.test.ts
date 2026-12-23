import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const bodyOf = (model: string, body: string) => resolveLook(fixtureValue(layeredArt(model)), { body }).body;
const ahead = (model: string, body: string) => fixtureValue(ballGrip(model, "run/e/0", body)).x;
const slid = (body: string) => {
  const { x, y } = groundShift(body, "fall/se/15");
  return Math.hypot(x, y);
};

it.each([
  ["hung_lineman", "f"],
  ["hung_marauder", "m"],
  ["hung_darksoul", "m"],
  ["chaos_hound", "x"],
])("keeps the woman chosen for %s only where the roster offers one", (model, body) => {
  expect(bodyOf(model, "f")).toBe(body);
});

it("carries the Chaos Hound's ball in his jaws, well ahead of a Lineman's hand", () => {
  expect(ahead("chaos_hound", "x")).toBeGreaterThan(ahead("hung_lineman", "m") + 5);
});

it("lays a knocked-down Lineman on his own square", () => {
  expect(slid("hung_lineman/m")).toBeGreaterThan(5);
});
