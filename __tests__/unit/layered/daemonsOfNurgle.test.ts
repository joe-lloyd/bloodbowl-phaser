import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const GRIPS = [
  { model: "nurgled_nurgling", run: { x: -5.2, y: -5.5 }, release: { x: 4.8, y: -5.6 }, fall: { x: 5.6, y: 0.3 } },
  { model: "nurgled_plaguebearer", run: { x: -7.5, y: -10.9 }, release: { x: 17.7, y: -40.1 }, fall: { x: 9, y: 7 } },
  { model: "nurgled_great_unclean_one", run: { x: -20.4, y: -14.7 }, release: { x: 12, y: -54.9 }, fall: { x: 4.9, y: 2.8 } },
];
const DAEMONS = GRIPS.map(({ model }) => model);

it("shows all three daemons on the roster card", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Daemons of Nurgle")).models)).toEqual(new Set(DAEMONS));
});

it.each(GRIPS)("puts the ball in the hand of $model while he runs, throws and falls", ({ model, run, release, fall }) => {
  expect(ballGrip(model, "run/se/0")).toEqual(run);
  expect(ballGrip(model, "pass/e/8")).toEqual(release);
  expect(ballGrip(model, "fall/n/15")).toEqual(fall);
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
