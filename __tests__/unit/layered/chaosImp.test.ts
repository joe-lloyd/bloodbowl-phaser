import { expect, it } from "vitest";
import { ballGrip, PASS_GRIP_MODELS } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const SEESAW = "chaos_imp_seesaw";
const CART = "chaos_imp_plague_cart";

it("keeps all seven Chaos Imp positions on the card", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Chaos Imp")).models)).toEqual(new Set([
    "chaos_imp_undivided", "chaos_imp_fearling", "chaos_imp_bubo",
    "chaos_imp_muse", "chaos_imp_malice", SEESAW, CART,
  ]));
});

it.each([SEESAW, CART])("keeps the saved x body of %s", (model) => {
  const art = fixtureValue(layeredArt(model));
  expect(resolveLook(art, { body: "x" }).body).toBe("x");
});

it("carries on the rear rider and releases on the eighth pass sample after wind-up", () => {
  expect(PASS_GRIP_MODELS.has(SEESAW)).toBe(true);
  expect(ballGrip(SEESAW, "run/se/0", "x")).toEqual({ x: -6.4, y: -52.2 });
  expect(ballGrip(SEESAW, "pass/e/8", "x")).toEqual({ x: -7.7, y: -45.4 });
  expect(ballGrip(SEESAW, "spill/se/7", "x")).toEqual({ x: 11.4, y: -23.2 });
});

it("leaves the Plague Cart without a pass or grip", () => {
  expect(fixtureValue(layeredArt(CART)).animations).not.toHaveProperty("pass");
  expect(PASS_GRIP_MODELS.has(CART)).toBe(false);
  expect(ballGrip(CART, "idle/se/0")).toBeUndefined();
});
