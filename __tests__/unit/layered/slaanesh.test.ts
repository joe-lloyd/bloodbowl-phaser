import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

it("shows the three mortal builds together", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Slaanesh")).models)).toEqual(
    new Set(["slaanesh_slave", "slaangor", "slaanesh_warrior"])
  );
});

it.each([
  { model: "slaanesh_slave", body: "f", x: 12.2, y: -34.6 },
  { model: "slaangor", body: "m", x: 7.3, y: -36.6 },
  { model: "slaanesh_warrior", body: "m", x: 14.9, y: -44.5 },
])("releases from the right glove of $model", ({ model, body, x, y }) => {
  expect(ballGrip(model, "pass/e/8", body)).toEqual({ x, y });
});

it("resolves the old male stand-in to the new Elf", () => {
  const elf = fixtureValue(layeredArt("slaanesh_slave"));
  expect(ballGrip("slaanesh_slave", "pass/e/8", "m")).toEqual({ x: 12.2, y: -34.6 });
  expect(ballGrip("slaanesh_slave", "pass/e/8")).toEqual({ x: 12.2, y: -34.6 });
  expect(resolveLook(elf, { body: "m" })).toEqual(resolveLook(elf, { body: "f" }));
});

it("centres both Warrior holds and preserves the early Fall", () => {
  expect(groundShift("slaanesh_warrior/m", "fall/se/2").x).toBeCloseTo(0);
  expect(groundShift("slaanesh_warrior/m", "fall/se/15")).toEqual({ x: -1.7, y: 8.9125 });
  expect(groundShift("slaanesh_warrior/m", "spill/se/7")).toEqual({ x: 6.225, y: -6.7 });
});
