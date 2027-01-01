import { expect, it } from "vitest";
import { ballGrip, PASS_GRIP_MODELS } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

it.each([
  { model: "malaldae_drone", release: { x: -3.6, y: -31.1 } },
  { model: "malaldae_harvester", release: { x: -19.5, y: -53.7 } },
  { model: "malaldae_reaver", release: undefined },
])("keeps the saved body and respects ball eligibility for $model", ({ model, release }) => {
  const art = fixtureValue(layeredArt(model));
  expect(resolveLook(art, { body: "m" })).toEqual(resolveLook(art, undefined));
  expect(PASS_GRIP_MODELS.has(model)).toBe(release !== undefined);
  expect(ballGrip(model, "pass/se/8")).toEqual(release);
});
