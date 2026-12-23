import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

it.each([
  ["crester", "m"],
  ["ignimbrite", "m"],
])("keeps the %s body a saved player holds and throws from the hand", (model, body) => {
  const art = fixtureValue(layeredArt(model));
  expect(art.layered.options).toEqual([]);
  expect(resolveLook(art, undefined).body).toBe(body);
  expect(resolveLook(art, { body: "f" }).body).toBe(body);
  expect(fixtureValue(ballGrip(model, "pass/se/8")).y).toBeLessThan(0);
});
