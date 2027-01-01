import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const MANEATER = "maneater";
const RIDER = "gnoblar_piggyback";

it("keeps the Gnoblar team separate from Ogre Kingdom", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Gnoblar")).models)).toEqual(
    new Set(["gnoblar_fighter", "gnoblar_trapper", "manbiter", RIDER, MANEATER])
  );
  expect(SECRET_POSITION_MODELS["Ogre Kingdom"]).toMatchObject({
    "Gnoblar Linemen": "gnoblar",
    Gorger: "ogre_blocker",
  });
});

it("keeps the ball high on the upper rider through release", () => {
  expect(ballGrip(RIDER, "run/se/0")).toEqual({ x: -6.2, y: -39.3 });
  expect(ballGrip(RIDER, "pass/e/8")).toEqual({ x: 3.7, y: -34.8 });
});

it.each([
  { body: "m", y: -62.3, spill: { x: 3.925, y: 3.3875 } },
  { body: "f", y: -61, spill: { x: 4.475, y: 3.8 } },
])("keeps the saved Maneater body $body and its own throw and landing", ({ body, y, spill }) => {
  expect(resolveLook(fixtureValue(layeredArt(MANEATER)), { body }).body).toBe(body);
  expect(ballGrip(MANEATER, "pass/e/8", body)).toEqual({ x: 8.3, y });
  expect(groundShift(`maneater/${body}`, "spill/se/7")).toEqual(spill);
});
