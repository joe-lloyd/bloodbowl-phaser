import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip, PASS_GRIP_MODELS } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

it.each([
  { name: "Simulacra", model: "barrow_simulacra", release: { x: 9.7, y: -37.1 }, spill: { x: 3.175, y: 1.8875 } },
  { name: "Wicker Man", model: "barrow_wicker_man", release: { x: -1.4, y: -42.8 }, spill: { x: 4.85, y: 0.475 } },
])("keeps the saved Barrow King $name on the recorded throw and landing", ({ name, model, release, spill }) => {
  expect(SECRET_POSITION_MODELS["Barrow King"]).toMatchObject({ [name]: model });
  const art = fixtureValue(layeredArt(model));
  expect(resolveLook(art, { body: "m" })).toEqual(resolveLook(art, undefined));
  expect(PASS_GRIP_MODELS.has(model)).toBe(true);
  expect(ballGrip(model, "pass/e/8", "m")).toEqual(release);
  expect(groundShift(`${model}/m`, "spill/se/7")).toEqual(spill);
});
