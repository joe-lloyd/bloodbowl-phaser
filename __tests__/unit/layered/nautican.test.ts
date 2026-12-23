import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

it.each([
  ["crester", "m"],
  ["ignimbrite", "m"],
  ["giant_crab", "x"],
])("keeps the %s body a saved player holds and throws from the hand", (model, body) => {
  const art = fixtureValue(layeredArt(model));
  expect(art.layered.options).toEqual([]);
  expect(resolveLook(art, undefined).body).toBe(body);
  expect(resolveLook(art, { body: "f" }).body).toBe(body);
  expect(fixtureValue(ballGrip(model, "pass/se/8")).y).toBeLessThan(0);
});

it("shows all three Nautican positions in the roster lineup", () => {
  const lineup = fixtureValue(rosterLineupArt("Nautican"));
  expect(lineup.models).toHaveLength(7);
  expect(new Set(lineup.models)).toEqual(new Set(["crester", "ignimbrite", "giant_crab"]));
});
