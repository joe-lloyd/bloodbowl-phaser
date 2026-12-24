import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const bodyOf = (model: string, body: string) => resolveLook(fixtureValue(layeredArt(model)), { body }).body;
const height = (model: string) => -fixtureValue(ballGrip(model, "pass/se/8", "f")).y;
const slid = (body: string, frame: number) => {
  const { x, y } = groundShift(body, `fall/se/${String(frame)}`);
  return Math.hypot(x, y);
};

it("shows Isha's own four players and leaves the Wood Elves to the Wood Elf roster", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Isha")).models)).toEqual(
    new Set(["great_sylph", "isha_naiad", "isha_sister", "sprite"]),
  );
  expect(Object.values(fixtureValue(SECRET_POSITION_MODELS["Isha"]))).not.toContain("we_lineman");
});

it.each(["isha_sister", "isha_naiad"])("draws a man saved as %s before she had her own model", (model) => {
  expect(bodyOf(model, "m")).toBe("f");
});

it("throws from a Great Sylph's height and from a Spite's", () => {
  expect(height("great_sylph")).toBeGreaterThan(height("isha_sister") + 10);
  expect(height("sprite")).toBeLessThan(height("isha_sister") - 10);
});

it("brings the Great Sylph down onto her own square without a jump between two frames", () => {
  const path = Array.from({ length: 16 }, (_, frame) => slid("great_sylph/f", frame));
  expect(path[15]).toBeGreaterThan(5);
  expect(Math.max(...path.slice(1).map((now, frame) => now - fixtureValue(path[frame])))).toBeLessThan(6);
});
