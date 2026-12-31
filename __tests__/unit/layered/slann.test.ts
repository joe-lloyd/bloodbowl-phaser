import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const LINEMAN = "slann_lineman";
const CATCHER = "slann_frog_catcher";
const BLITZER = "slann_frog_blitzer";
const KROXIGOR = "slann_kroxigor";

it("shows all four Slann on the roster card", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Slann")).models)).toEqual(new Set([LINEMAN, CATCHER, BLITZER, KROXIGOR]));
});

it("leaves the frogs and Kroxigors of other teams as they were", () => {
  expect(SECRET_POSITION_MODELS["Lustrian Pact"]).toMatchObject({
    "Slann Catcher": "slann_catcher",
    "Slann Blitzer": "slann_blitzer",
    Kroxigor: "kroxigor",
  });
  expect(SECRET_POSITION_MODELS["Skink"]).toMatchObject({ Kroxigor: "secret_skink_kroxigor" });
});

it.each([
  { model: LINEMAN, run: { x: -14.1, y: -18.2 }, release: { x: -2, y: -28.3 } },
  { model: CATCHER, run: { x: -10.2, y: -25.8 }, release: { x: 7.9, y: -34 } },
  { model: BLITZER, run: { x: -15.8, y: -13.5 }, release: { x: -4, y: -25 } },
  { model: KROXIGOR, run: { x: -23.9, y: -27.8 }, release: { x: 5.7, y: -56 } },
])("carries and throws with the right hand of $model", ({ model, run, release }) => {
  expect(ballGrip(model, "run/se/0", "m")).toEqual(run);
  expect(ballGrip(model, "pass/e/8")).toEqual(release);
});

it("moves the ball with the Kroxigor when he lands on his square", () => {
  expect(ballGrip(KROXIGOR, "fall/n/15")).toEqual({ x: -15.4, y: 7.9 });
  expect(ballGrip(KROXIGOR, "spill/se/7")).toEqual({ x: -36.3, y: 11.6 });
});

it.each([
  { model: LINEMAN, spill: { x: 5.775, y: 4.6125 } },
  { model: CATCHER, spill: { x: 5.35, y: 7.1 } },
  { model: BLITZER, spill: { x: 6.375, y: 4.625 } },
  { model: KROXIGOR, spill: { x: -7.4, y: -2.125 } },
])("centres the failed dodge of $model and leaves the run alone", ({ model, spill }) => {
  expect(groundShift(`${model}/m`, "spill/se/7")).toEqual(spill);
  expect(groundShift(`${model}/m`, "run/se/3")).toEqual({ x: 0, y: 0 });
});

it("draws the same Kroxigor for a save that stored the old one's body", () => {
  const art = fixtureValue(layeredArt(KROXIGOR));
  expect(resolveLook(art, { body: "m" })).toEqual(resolveLook(art, undefined));
});
