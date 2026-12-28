import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const ahead = (model: string, body: string) => fixtureValue(ballGrip(model, "run/e/0", body)).x;

it("carries the Chaos Hound's ball in his jaws, well ahead of a Lineman's hand", () => {
  expect(ahead("chaos_hound", "x")).toBeGreaterThan(ahead("hung_lineman", "m") + 5);
});

