import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const APES = ["ape_bonobo", "ape_orangutan", "ape_chimpanzee", "simyin_gorilla", "ape_silverback"];

it("shows all five of Simyin's own apes in the lineup", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Simyin")).models)).toEqual(new Set(APES));
});

it.each(APES)("draws %s with one body, holds the ball and lies on its square", (model) => {
  const { body } = resolveLook(fixtureValue(layeredArt(model)), { body: "f" });
  expect(body).toBe("m");
  expect(fixtureValue(ballGrip(model, "pass/se/8", body)).y).toBeLessThan(0);
  const down = groundShift(`${model}/${body}`, "fall/se/15");
  expect(Math.hypot(down.x, down.y)).toBeGreaterThan(3);
  expect(groundShift(`${model}/${body}`, "idle/se/0")).toEqual({ x: 0, y: 0 });
});
