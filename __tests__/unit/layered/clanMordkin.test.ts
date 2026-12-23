import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const WARP_RUNNER = "clan_mordkin_warp_runners";

it("keeps the body a saved Warp Runner holds", () => {
  const art = fixtureValue(layeredArt(WARP_RUNNER));
  expect(resolveLook(art, { body: "f" }).body).toBe("f");
  expect(resolveLook(art, { body: "m" }).body).toBe("m");
});

it("throws from each Warp Runner's own hand", () => {
  const male = fixtureValue(ballGrip(WARP_RUNNER, "pass/se/8", "m"));
  const female = fixtureValue(ballGrip(WARP_RUNNER, "pass/se/8", "f"));
  expect(male.y).toBeLessThan(0);
  expect(female).not.toEqual(male);
});
