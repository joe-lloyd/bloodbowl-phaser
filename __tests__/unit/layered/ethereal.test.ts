import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const OWN = ["banshee", "cairn_wraith", "ghost", "wraith"].map((name) => `ethereal_${name}`);
const THROWS = ["ethereal_banshee", "ethereal_cairn_wraith"];

it("gives a ball hand and a throw to the Cairn Wraith and the Banshee alone", () => {
  expect(OWN.filter((model) => ballGrip(model, "run/e/0", "m"))).toEqual(THROWS);
  expect(OWN.filter((model) => "pass" in fixtureValue(layeredArt(model)).animations)).toEqual(THROWS);
});

