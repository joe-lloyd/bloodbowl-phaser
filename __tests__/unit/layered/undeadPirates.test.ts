import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const zombie = "undead_pirates_zombie";
const lord = "undead_pirates_vampire_lord";
const skeleton = "undead_pirates_skeleton";
const hulk = "undead_pirates_hulk";
const syreen = "syreen";

it("keeps all five pirate models on the card and the Golem team's original Zombie", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Undead Pirate")).models)).toEqual(new Set([zombie, lord, skeleton, hulk, syreen]));
  expect(SECRET_POSITION_MODELS["Flesh Golem"]).toMatchObject({ Zombie: "zombie", "Flesh Golem": "flesh_golem" });
});

it.each([
  { model: zombie, body: "m", x: 20.4658, y: -33.1887 },
  { model: zombie, body: "f", x: 8.6682, y: -33.4699 },
  { model: skeleton, body: "m", x: 10.5974, y: -35.5756 },
  { model: syreen, body: "f", x: -5.8304, y: -28.2857 },
  { model: hulk, body: "m", x: 32.554, y: -53.3342 },
  { model: lord, body: "m", x: 21.5074, y: -46.1675 },
  { model: lord, body: "f", x: 24.6874, y: -52.59 },
])("routes saved $model/$body to its throwing hand and keeps its fitted landing", ({ model, body, x, y }) => {
  const look = resolveLook(fixtureValue(layeredArt(model)), { body });
  expect(look.body).toBe(body);
  expect(ballGrip(model, "pass/e/8", look.body)).toEqual({ x, y });
  expect(groundShift(model + "/" + body, "fall/se/15")).toEqual({ x: 0, y: 0 });
  expect(groundShift(model + "/" + body, "spill/se/7")).toEqual({ x: 0, y: 0 });
});

it("uses the Syreen's hand even when a save has no appearance", () => {
  expect(ballGrip(syreen, "pass/e/8")).toEqual({ x: -5.8304, y: -28.2857 });
});
