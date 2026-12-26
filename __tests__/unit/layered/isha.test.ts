import { expect, it } from "vitest";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const bodyOf = (model: string, body: string) => resolveLook(fixtureValue(layeredArt(model)), { body }).body;
const slid = (body: string, frame: number) => {
  const { x, y } = groundShift(body, `fall/se/${String(frame)}`);
  return Math.hypot(x, y);
};

it.each(["isha_sister", "isha_naiad"])("draws a man saved as %s before she had her own model", (model) => {
  expect(bodyOf(model, "m")).toBe("f");
});

it("brings the Great Sylph down onto her own square without a jump between two frames", () => {
  const path = Array.from({ length: 16 }, (_, frame) => slid("great_sylph/f", frame));
  expect(path[15]).toBeGreaterThan(5);
  expect(Math.max(...path.slice(1).map((now, frame) => now - fixtureValue(path[frame])))).toBeLessThan(6);
});
