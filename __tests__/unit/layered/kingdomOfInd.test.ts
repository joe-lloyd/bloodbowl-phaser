import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const bodyOf = (model: string, body: string) => resolveLook(fixtureValue(layeredArt(model)), { body }).body;
const ahead = (model: string, body: string) => fixtureValue(ballGrip(model, "run/e/0", body)).x;

it.each([
  ["ind_lineman", "f"],
  ["kalite", "f"],
  ["ind_bengal", "m"],
  ["basilisk", "x"],
])("keeps the woman chosen for %s only where the roster offers one", (model, body) => {
  expect(bodyOf(model, "f")).toBe(body);
});

it("carries the Basilisk's ball in his jaws, well ahead of a Lineman's hand", () => {
  expect(ahead("basilisk", "x")).toBeGreaterThan(ahead("ind_lineman", "m") + 5);
});
