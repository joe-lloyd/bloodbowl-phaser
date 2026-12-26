import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const OWN = ["banshee", "cairn_wraith", "ghost", "wraith"].map((name) => `ethereal_${name}`);
const THROWS = ["ethereal_banshee", "ethereal_cairn_wraith"];
const lineup = (roster: Parameters<typeof rosterLineupArt>[0]) => fixtureValue(rosterLineupArt(roster)).models;

it("shows Ethereal's own four players", () => {
  expect([...new Set(lineup("Ethereal"))].sort()).toEqual(OWN);
});

it.each(["Necromantic Horror", "Barrow King"] as const)("leaves %s with its own wraiths", (roster) => {
  expect(lineup(roster).filter((model) => OWN.includes(model))).toEqual([]);
});

it("gives a ball hand and a throw to the Cairn Wraith and the Banshee alone", () => {
  expect(OWN.filter((model) => ballGrip(model, "run/e/0", "m"))).toEqual(THROWS);
  expect(OWN.filter((model) => "pass" in fixtureValue(layeredArt(model)).animations)).toEqual(THROWS);
});

it.each(OWN)("leaves a fallen %s where the art laid them, centred on the square", (model) => {
  expect(groundShift(`${model}/m`, "fall/se/15")).toEqual({ x: 0, y: 0 });
});
