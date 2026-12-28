import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const CULTIST = "khorned_cultist";
const DAEMONS = ["khorned_bloodletter", "khorned_bloodthirster"];

it.each(DAEMONS)("never lets %s hold or throw the ball", (model) => {
  expect(ballGrip(model, "run/se/0")).toBeUndefined();
  expect(fixtureValue(layeredArt(model)).animations).not.toHaveProperty("pass");
  expect(fixtureValue(layeredArt(CULTIST)).animations).toHaveProperty("pass");
});

