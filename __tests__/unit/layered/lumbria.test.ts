import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

it.each([
  { model: "drop_bear", saved: "x", body: "x" },
])("draws a saved $model, holds the ball at release and lies on its square", ({ model, saved, body }) => {
  expect(resolveLook(fixtureValue(layeredArt(model)), { body: saved }).body).toBe(body);
  expect(fixtureValue(ballGrip(model, "pass/se/8", body)).y).toBeLessThan(0);
  const down = groundShift(`${model}/${body}`, "fall/se/15");
  expect(Math.hypot(down.x, down.y)).toBeGreaterThan(4);
  expect(groundShift(`${model}/${body}`, "idle/se/0")).toEqual({ x: 0, y: 0 });
});
