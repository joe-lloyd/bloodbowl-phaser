import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const CULTIST = "khorned_cultist";
const DAEMONS = ["khorned_bloodletter", "khorned_bloodthirster"];

it("shows the Cultist and both daemons on the roster card", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Daemons of Khorne")).models)).toEqual(new Set([CULTIST, ...DAEMONS]));
});

it.each(DAEMONS)("never lets %s hold or throw the ball", (model) => {
  expect(ballGrip(model, "run/se/0")).toBeUndefined();
  expect(fixtureValue(layeredArt(model)).animations).not.toHaveProperty("pass");
  expect(fixtureValue(layeredArt(CULTIST)).animations).toHaveProperty("pass");
});

it.each(DAEMONS)("draws %s whatever body an older save holds", (model) => {
  expect(resolveLook(fixtureValue(layeredArt(model)), { body: "f" }).body).toBe("m");
});

it.each(DAEMONS)("lays a fallen %s on its square and leaves it alone standing", (model) => {
  const { x, y } = groundShift(`${model}/m`, "fall/se/15");
  expect(Math.hypot(x, y)).toBeGreaterThan(5);
  expect(groundShift(`${model}/m`, "run/se/3")).toEqual({ x: 0, y: 0 });
});
