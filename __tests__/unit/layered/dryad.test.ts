import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const OAK = "dryad_oak";

it("shows all four seasons on the Dryad roster card", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Dryad")).models)).toEqual(
    new Set(["dryad_sapling", "dryad_birch", OAK, "dryad_willow"])
  );
});

it.each([
  { frame: "run/se/0", hand: { x: -17.6, y: -2.7 } },
  { frame: "pass/e/8", hand: { x: 3.9, y: -27.4 } },
  { frame: "fall/n/15", hand: { x: 30.8, y: -2.1 } },
  { frame: "spill/se/7", hand: { x: -26.8, y: 2.3 } },
])("keeps the ball in the Oak's right hand on $frame", ({ frame, hand }) => {
  expect(ballGrip(OAK, frame, "m")).toEqual(hand);
});

it.each([
  { frame: "fall/se/15", shift: { x: -1.525, y: 10.9 } },
  { frame: "spill/se/7", shift: { x: 9.675, y: -2.0125 } },
  { frame: "run/se/3", shift: { x: 0, y: 0 } },
])("centres the Oak on his square on $frame", ({ frame, shift }) => {
  expect(groundShift(`${OAK}/m`, frame)).toEqual(shift);
});

it("draws the same Oak for a save that stored his old body", () => {
  const art = fixtureValue(layeredArt(OAK));
  expect(resolveLook(art, { body: "m" })).toEqual(resolveLook(art, undefined));
});
