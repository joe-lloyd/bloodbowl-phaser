import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const positions = {
  Skink: "secret_skink_runner",
  "Chameleon Skink": "secret_skink_chameleon",
  "Red Crested Skink": "red_crested_skink",
  Kroxigor: "secret_skink_kroxigor",
  "Kroxigor Ancient": "kroxigor_ancient",
};

it("shows all five Skink positions without changing the Lustrian Pact", () => {
  expect(SECRET_POSITION_MODELS["Skink"]).toMatchObject(positions);
  expect(new Set(fixtureValue(rosterLineupArt("Skink")).models)).toEqual(new Set(Object.values(positions)));
  expect(SECRET_POSITION_MODELS["Lustrian Pact"]).toMatchObject({ Skink: "skink", Kroxigor: "kroxigor" });
});

it.each([
  { model: positions.Skink, x: 8.17, y: -18.427 },
  { model: positions["Red Crested Skink"], x: 6.452, y: -18.971 },
  { model: positions["Chameleon Skink"], x: 9.708, y: -15.282 },
  { model: positions.Kroxigor, x: 14.795, y: -53.337 },
  { model: positions["Kroxigor Ancient"], x: 15.125, y: -47.639 },
])("uses the fitted release and keeps the original body for $model", ({ model, x, y }) => {
  expect(ballGrip(model, "pass/e/8", "m")).toEqual({ x, y });
  const art = fixtureValue(layeredArt(model));
  expect(resolveLook(art, { body: "m" })).toEqual(resolveLook(art, undefined));
  expect(resolveLook(art, undefined).body).toBe("m");
  expect(groundShift(`${model}/m`, "fall/se/15").x).toBe(0);
  expect(groundShift(`${model}/m`, "spill/se/7").x).toBe(0);
});
