import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const height = (model: string) => -fixtureValue(ballGrip(model, "pass/se/8", "f")).y;
const slid = (body: string, frame: number) => {
  const { x, y } = groundShift(body, `fall/se/${String(frame)}`);
  return Math.hypot(x, y);
};

it("throws from a Great Sylph's height and from a Spite's", () => {
  expect(height("great_sylph")).toBeGreaterThan(height("isha_sister") + 10);
  expect(height("sprite")).toBeLessThan(height("isha_sister") - 10);
});

it("brings the Great Sylph down onto her own square without a jump between two frames", () => {
  const path = Array.from({ length: 16 }, (_, frame) => slid("great_sylph/f", frame));
  expect(path[15]).toBeGreaterThan(5);
  expect(Math.max(...path.slice(1).map((now, frame) => now - fixtureValue(path[frame])))).toBeLessThan(6);
});
