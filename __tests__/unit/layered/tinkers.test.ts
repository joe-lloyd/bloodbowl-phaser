import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const GUARD = "gnome_guard";
const BOMBER = "gnome_bombardier";
const MACHINE = "gnome_contraption";
const TEAM = "Gnome Tinkers";

it("routes the Tinkers lineup to all five positions", () => {
  const positions = fixtureValue(SECRET_POSITION_MODELS[TEAM]);
  expect(positions).toEqual({
    "Gnome Guard": GUARD,
    "Craftmaster Runners": "gnome_runner",
    "Craftmaster Blitzers": "gnome_blitzer",
    "Craftmaster Bombardier": BOMBER,
    "Gnomish Contraption": MACHINE,
  });
  expect(new Set(fixtureValue(rosterLineupArt(TEAM)).models)).toEqual(new Set(Object.values(positions)));
});

it.each([
  [GUARD, "m", { x: 3.8, y: -14.89 }],
  [GUARD, "f", { x: 4.1, y: -13.69 }],
  ["gnome_runner", "m", { x: 4.36, y: -14.48 }],
  ["gnome_blitzer", "m", { x: 6.25, y: -14.17 }],
  [BOMBER, "m", { x: 17.56, y: -14.31 }],
  [BOMBER, "f", { x: 15.51, y: -16.84 }],
  [MACHINE, "x", { x: -12.17, y: 0.08 }],
] as const)("releases at the fitted socket of %s/%s", (model, body, grip) => {
  expect(ballGrip(model, "pass/e/8", body)).toEqual(grip);
});

it.each([GUARD, BOMBER])("keeps the saved female build of %s", (model) => {
  const art = fixtureValue(layeredArt(model));
  expect(resolveLook(art, { body: "f" }).body).toBe("f");
});

it("centres the machine after the spill without moving its running grip", () => {
  const shift = groundShift("gnome_contraption/x", "spill/se/7");
  expect(shift.x).toBeCloseTo(-15.54245, 5);
  expect(shift.y).toBeCloseTo(-5.52841, 5);
  expect(ballGrip(MACHINE, "run/se/0", "x")).toEqual({ x: -31.34, y: -13.39 });
});
