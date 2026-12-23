import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const bodyOf = (model: string, body: string) => resolveLook(fixtureValue(layeredArt(model)), { body }).body;
const ahead = (model: string, body: string) => fixtureValue(ballGrip(model, "run/e/0", body)).x;
const slid = (body: string, frame: number) => {
  const { x, y } = groundShift(body, `fall/se/${String(frame)}`);
  return Math.hypot(x, y);
};

it("shows the Kingdom of Ind's own five players and leaves the Werecat to the Were roster", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Kingdom of Ind")).models)).toEqual(
    new Set(["basilisk", "ganasa", "ind_bengal", "ind_lineman", "kalite"]),
  );
  expect(Object.values(fixtureValue(SECRET_POSITION_MODELS["Were"]))).toContain("werecat");
});

it.each([
  ["ind_lineman", "f"],
  ["kalite", "f"],
  ["ind_bengal", "m"],
  ["basilisk", "x"],
  ["ganasa", "m"],
])("keeps the woman chosen for %s only where the roster offers one", (model, body) => {
  expect(bodyOf(model, "f")).toBe(body);
});

it("carries the Basilisk's ball in his jaws, well ahead of a Lineman's hand", () => {
  expect(ahead("basilisk", "x")).toBeGreaterThan(ahead("ind_lineman", "m") + 5);
});

it("brings the Ganasa down onto his own square without a jump between two frames", () => {
  const path = Array.from({ length: 16 }, (_, frame) => slid("ganasa/m", frame));
  expect(path[15]).toBeGreaterThan(15);
  expect(Math.max(...path.slice(1).map((now, frame) => now - fixtureValue(path[frame])))).toBeLessThan(6);
});
