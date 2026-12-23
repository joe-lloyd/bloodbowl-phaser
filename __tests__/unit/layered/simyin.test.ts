import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const APES = ["ape_bonobo", "ape_orangutan", "ape_chimpanzee"];

it.each(APES)("draws %s with one body, holds the ball and lies on its square", (model) => {
  const { body } = resolveLook(fixtureValue(layeredArt(model)), { body: "f" });
  expect(body).toBe("m");
  expect(fixtureValue(ballGrip(model, "pass/se/8", body)).y).toBeLessThan(0);
  const down = groundShift(`${model}/${body}`, "fall/se/15");
  expect(Math.hypot(down.x, down.y)).toBeGreaterThan(3);
  expect(groundShift(`${model}/${body}`, "idle/se/0")).toEqual({ x: 0, y: 0 });
});
