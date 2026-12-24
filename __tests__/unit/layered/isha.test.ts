import { expect, it } from "vitest";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const bodyOf = (model: string, body: string) => resolveLook(fixtureValue(layeredArt(model)), { body }).body;

it.each(["isha_sister", "isha_naiad"])("draws a man saved as %s before she had her own model", (model) => {
  expect(bodyOf(model, "m")).toBe("f");
});
