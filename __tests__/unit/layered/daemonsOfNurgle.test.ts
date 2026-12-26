import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const DAEMONS = ["nurgled_nurgling", "nurgled_plaguebearer", "nurgled_great_unclean_one"];

it("shows all three daemons on the roster card", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Daemons of Nurgle")).models)).toEqual(new Set(DAEMONS));
});

it.each(DAEMONS)("puts the ball in the hand of %s while he runs, throws and falls", (model) => {
  expect(ballGrip(model, "run/se/0")).toBeDefined();
  expect(ballGrip(model, "pass/e/8")).toBeDefined();
  expect(ballGrip(model, "fall/n/15")).toBeDefined();
  expect(fixtureValue(layeredArt(model)).animations).toHaveProperty("pass", 18);
});

it.each(DAEMONS)("draws %s whatever body an older save holds", (model) => {
  expect(resolveLook(fixtureValue(layeredArt(model)), { body: "f" }).body).toBe("m");
});

it.each(DAEMONS)("lays a fallen %s on his square and leaves him alone standing", (model) => {
  const { x, y } = groundShift(`${model}/m`, "fall/se/15");
  expect(Math.hypot(x, y)).toBeGreaterThan(0);
  expect(groundShift(`${model}/m`, "run/se/3")).toEqual({ x: 0, y: 0 });
});
