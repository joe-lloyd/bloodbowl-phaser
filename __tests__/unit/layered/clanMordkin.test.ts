import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const WARP_RUNNER = "clan_mordkin_warp_runners";

it("throws from each Warp Runner's own hand", () => {
  const male = fixtureValue(ballGrip(WARP_RUNNER, "pass/se/8", "m"));
  const female = fixtureValue(ballGrip(WARP_RUNNER, "pass/se/8", "f"));
  expect(male.y).toBeLessThan(0);
  expect(female).not.toEqual(male);
});
