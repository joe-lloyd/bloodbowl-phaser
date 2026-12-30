import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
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

it.each([
  ["Halflings", FIELD],
  ["Komusubi Halfling", "ninjafling_komusubi"],
  ["Ninja Halfling", "ninjafling_ninja"],
])("keeps the saved body of %s when switching away from the Halfling team art", (position, model) => {
  expect(modelFor(ROSTER, position)).toBe(model);
  const art = fixtureValue(layeredArt(model));
  expect(resolveLook(art, { body: "f" }).body).toBe("f");
  expect(resolveLook(art, undefined).body).toBe("m");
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
