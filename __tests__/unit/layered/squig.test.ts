import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { modelFor } from "../../../src/game/presentation/playerArt";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const HERDER = "secret_squig_herder";
const HOPPER = "secret_squig_hopper";
const GIANT = "secret_giant_cave_squig";
const BEASTS = [GIANT, "mangler_squig", "cave_squig", "squig_gobba"];

it("shows six positions on the Squig card and keeps the Night Goblin models", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Squig")).models)).toEqual(new Set([HERDER, HOPPER, ...BEASTS]));
  expect(modelFor("Night Goblin", "Squig Wrangler")).toBe("squig_wrangler");
  expect(modelFor("Night Goblin", "Squig Hopper")).toBe("squig_hopper");
  expect(modelFor("Night Goblin", "Cave Squig")).toBe("cave_maw");
});

it.each([
  { model: HERDER, body: "m", x: 2.002, y: -18.3831 },
  { model: HERDER, body: "f", x: 4.011, y: -19.8465 },
  { model: HOPPER, body: "m", x: -0.323, y: -22.7274 },
  { model: HOPPER, body: "f", x: -4.372, y: -38.7976 },
])("uses the saved $model body $body and its throwing glove", ({ model, body, x, y }) => {
  const look = resolveLook(fixtureValue(layeredArt(model)), { body });
  expect(look.body).toBe(body);
  expect(ballGrip(model, "pass/e/8", look.body)).toEqual({ x, y });
});

it.each(BEASTS)("keeps %s off pass even when the roster lists a passing stat", (model) => {
  expect(fixtureValue(layeredArt(model)).animations["pass"]).toBeUndefined();
  expect(ballGrip(model, "pass/e/8")).toBeUndefined();
});

it("centres the Giant separately for a knock-down and a failed dodge", () => {
  expect(groundShift(GIANT + "/m", "fall/se/15").x).toBeCloseTo(1.32);
  expect(groundShift(GIANT + "/m", "spill/se/7").y).toBeCloseTo(1.355);
});
