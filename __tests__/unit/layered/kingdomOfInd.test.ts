import { expect, it } from "vitest";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const bodyOf = (model: string, body: string) => resolveLook(fixtureValue(layeredArt(model)), { body }).body;

it.each([
  ["ind_lineman", "f"],
  ["kalite", "f"],
  ["ind_bengal", "m"],
])("keeps the woman chosen for %s only where the roster offers one", (model, body) => {
  expect(bodyOf(model, "f")).toBe(body);
});
