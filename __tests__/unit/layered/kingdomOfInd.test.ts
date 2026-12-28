import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const ahead = (model: string, body: string) => fixtureValue(ballGrip(model, "run/e/0", body)).x;
const slid = (body: string, frame: number) => {
  const { x, y } = groundShift(body, `fall/se/${String(frame)}`);
  return Math.hypot(x, y);
};

it("carries the Basilisk's ball in his jaws, well ahead of a Lineman's hand", () => {
  expect(ahead("basilisk", "x")).toBeGreaterThan(ahead("ind_lineman", "m") + 5);
});

it("brings the Ganasa down onto his own square without a jump between two frames", () => {
  const path = Array.from({ length: 16 }, (_, frame) => slid("ganasa/m", frame));
  expect(path[15]).toBeGreaterThan(15);
  expect(Math.max(...path.slice(1).map((now, frame) => now - fixtureValue(path[frame])))).toBeLessThan(6);
});
