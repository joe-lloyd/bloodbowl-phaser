import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const bodyOf = (model: string, body: string) => resolveLook(fixtureValue(layeredArt(model)), { body }).body;
const ahead = (model: string) => fixtureValue(ballGrip(model, "run/e/0", "m")).x;
const slid = (body: string) => {
  const { x, y } = groundShift(body, "fall/se/15");
  return Math.hypot(x, y);
};

it("shows the Engineers' own seven players and leaves the main Dwarfs with theirs", () => {
  const own = ["ballzooka", "bombardier", "deathroller", "engineer", "kicker", "master", "runner"].map((name) => `engineers_${name}`);
  expect(new Set(fixtureValue(rosterLineupArt("Dwarf Engineer (zhufbar)")).models)).toEqual(new Set(own));
  expect(fixtureValue(rosterLineupArt("Dwarf")).models.filter((model) => own.includes(model))).toEqual([]);
});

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

it("lays fallen walkers on their square and leaves the Deathroller where it stands", () => {
  expect(slid("engineers_master/f")).toBeGreaterThan(5);
  expect(slid("engineers_deathroller/m")).toBe(0);
});
