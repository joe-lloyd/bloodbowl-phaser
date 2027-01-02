import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

it("keeps Were, Kurnous and Kislev on their own bear and wolf models", () => {
  expect(SECRET_POSITION_MODELS["Were"]).toEqual({
    Werecat: "werecat",
    Werewolves: "were_wolf",
    Werebear: "were_bear",
  });
  expect(fixtureValue(rosterLineupArt("Were")).models.slice(0, 3)).toEqual(["werecat", "were_bear", "were_wolf"]);
  expect(SECRET_POSITION_MODELS["Kurnous"]).toMatchObject({
    "Shape Changer - Bear": "kurnous_bear",
    "Shape Changer - Wolf": "kurnous_wolf",
  });
  expect(SECRET_POSITION_MODELS["Kislev"]).toMatchObject({ "Trained Werebear": "werebear" });
});

it.each([
  { model: "werecat", release: { x: 4.8, y: -29.8 }, spill: { x: 0, y: 0 } },
  { model: "were_wolf", release: { x: 2.1, y: -33.1 }, spill: { x: 3.225, y: 0.95 } },
  { model: "were_bear", release: { x: 11.2, y: -55.9 }, spill: { x: 2.875, y: 2.0625 } },
])("uses the recorded release and landing for a saved $model", ({ model, release, spill }) => {
  const art = fixtureValue(layeredArt(model));
  expect(resolveLook(art, { body: "m" })).toEqual(resolveLook(art, undefined));
  expect(ballGrip(model, "pass/e/8", "m")).toEqual(release);
  const shift = groundShift(`${model}/m`, "spill/se/7");
  expect(shift.x).toBeCloseTo(spill.x, 4);
  expect(shift.y).toBeCloseTo(spill.y, 4);
});
