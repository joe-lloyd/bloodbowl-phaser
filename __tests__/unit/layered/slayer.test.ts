import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip, PASS_GRIP_MODELS } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const ROSTER = "Slayers (karak Kadrin)";
const LINE = "slayer_lineman";
const RUNNER = "slayer_runner";
const GIANT = "giant_slayer";
const DOOM = "doom_seeker";

it("routes the five Slayer positions to their own lineup", () => {
  expect(SECRET_POSITION_MODELS[ROSTER]).toEqual({
    "Slayer Linemen": LINE,
    "Slayer Runners": RUNNER,
    "Troll Slayers": "slayer",
    "Giant Slayers": GIANT,
    "Doom Seeker": DOOM,
  });
  expect(new Set(fixtureValue(rosterLineupArt(ROSTER)).models)).toEqual(new Set([LINE, RUNNER, "slayer", GIANT, DOOM]));
});

it.each([
  { model: LINE, x: 0.3, y: -28.8 },
  { model: RUNNER, x: 1.3, y: -30.3 },
])("keeps a saved female $model and her release socket", ({ model, x, y }) => {
  expect(resolveLook(fixtureValue(layeredArt(model)), { body: "f" }).body).toBe("f");
  expect(ballGrip(model, "pass/e/8", "f")).toEqual({ x, y });
});

it("keeps the Doom Seeker out of the pass and carry tables", () => {
  expect(PASS_GRIP_MODELS.has(DOOM)).toBe(false);
  expect(ballGrip(DOOM, "run/se/9")).toBeUndefined();
});

it("centres the Giant Slayer from impact to the held pose", () => {
  const centre = { x: -4.55, y: 12.6 };
  expect(groundShift("giant_slayer/m", "fall/se/7")).toEqual(centre);
  expect(groundShift("giant_slayer/m", "fall/se/15")).toEqual(centre);
});
