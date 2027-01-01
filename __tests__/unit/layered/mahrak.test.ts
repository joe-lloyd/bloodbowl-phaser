import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip, PASS_GRIP_MODELS } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const positions = {
  Skeletons: "mahrak_skeleton_lineman",
  "Blitz-Ra": "mahrak_blitz_ra",
  "Jackal Runner": "jackal_runner",
  "Golden Host": "golden_host",
};

it("draws the Mahrak squad without replacing Ka-sabar's shared models", () => {
  expect(SECRET_POSITION_MODELS["Mahrak"]).toEqual(positions);
  expect(new Set(fixtureValue(rosterLineupArt("Mahrak")).models)).toEqual(new Set(Object.values(positions)));
  expect(Object.values(fixtureValue(SECRET_POSITION_MODELS["Ka-sabar"]))).toEqual(
    expect.arrayContaining(["skeleton", "anointed_blitzer"])
  );
});

it.each([
  [positions.Skeletons, 11.9, -38.7],
  [positions["Blitz-Ra"], 13.1, -33.6],
  [positions["Jackal Runner"], 14.6, -36.6],
  [positions["Golden Host"], 12.5, -42.6],
] as const)("releases the eastward pass from %s's hand", (model, x, y) => {
  expect(PASS_GRIP_MODELS.has(model)).toBe(true);
  expect(ballGrip(model, "pass/e/8", "m")).toEqual({ x, y });
});

it("centres the Host's dive once and leaves the knock-down in place", () => {
  expect(groundShift("golden_host/m", "spill/se/7")).toEqual({ x: 3.375, y: 0.25 });
  expect(groundShift("golden_host/m", "fall/se/15").x).toBe(0);
});

it("draws the Mahrak Blitz-Ra for a save with the Anointed Blitzer body", () => {
  const art = fixtureValue(layeredArt(positions["Blitz-Ra"]));
  expect(resolveLook(art, { body: "x" })).toMatchObject({ body: "m", layers: ["base"] });
});
