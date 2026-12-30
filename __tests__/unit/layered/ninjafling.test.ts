import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { modelFor } from "../../../src/game/presentation/playerArt";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const ROSTER = "Ninja Halfling";
const FIELD = "ninjafling_halfling";
const FOO = "ninjafling_foo_statue";

it("shows all five Ninja Flings positions on the playable roster card", () => {
  expect(new Set(fixtureValue(rosterLineupArt(ROSTER)).models)).toEqual(
    new Set([FIELD, "ninjafling_komusubi", "ninjafling_ninja", "kamikaze_halfling", FOO])
  );
});

it("keeps the original teams on their own models", () => {
  expect(modelFor("Halfling", "Halfling Hopeful")).toBe("halfling_hopeful");
  expect(modelFor("Tomb Kings", "Tomb Guardian")).toBe("tomb_guardian");
});

it("releases from the fitted glove or jaw at game frame eight", () => {
  expect(ballGrip(FIELD, "pass/se/8", "m")).toEqual({ x: -4.5, y: -15.9 });
  expect(ballGrip(FIELD, "pass/se/8", "f")).toEqual({ x: -3.7, y: -15.7 });
  expect(ballGrip(FOO, "pass/se/8")).toEqual({ x: 2.1, y: -18.6 });
});
