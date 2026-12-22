import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const ELEMENTS = ["earth", "water", "fire", "air", "incarnate"].map((element) => `elementalearth_${element}`);

it("shows the Earth roster's own five players and leaves the Air roster with its own", () => {
  const models = (name: "Elemental - Earth" | "Elemental - Air") => new Set(fixtureValue(rosterLineupArt(name)).models);
  expect(models("Elemental - Earth")).toEqual(new Set(ELEMENTS));
  expect([...models("Elemental - Air")].filter((model) => ELEMENTS.includes(model))).toEqual([]);
});

it.each(ELEMENTS)("draws %s with his one body, holds the ball and lies on his square", (model) => {
  const { body } = resolveLook(fixtureValue(layeredArt(model)), { body: "m" });
  expect(body).toBe("x");
  expect(fixtureValue(ballGrip(model, "pass/se/8", body)).y).toBeLessThan(0);
  const down = groundShift(`${model}/${body}`, "fall/se/15");
  expect(Math.hypot(down.x, down.y)).toBeGreaterThan(5);
  expect(groundShift(`${model}/${body}`, "idle/se/0")).toEqual({ x: 0, y: 0 });
});
