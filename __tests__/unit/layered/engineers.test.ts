import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const bodyOf = (model: string, body: string) => resolveLook(fixtureValue(layeredArt(model)), { body }).body;
const ahead = (model: string) => fixtureValue(ballGrip(model, "run/e/0", "m")).x;

it.each([
  ["engineers_engineer", "f"],
  ["engineers_kicker", "f"],
  ["engineers_master", "f"],
  ["engineers_runner", "m"],
  ["engineers_deathroller", "m"],
])("keeps the woman chosen for %s only where the roster offers one", (model, body) => {
  expect(bodyOf(model, "f")).toBe(body);
});

it("carries the Ballzooka's ball in the bell of his tube, well ahead of an Engineer's hand", () => {
  expect(ahead("engineers_ballzooka")).toBeGreaterThan(ahead("engineers_engineer") + 5);
});

