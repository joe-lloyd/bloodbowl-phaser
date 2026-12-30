import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { modelFor } from "../../../src/game/presentation/playerArt";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const TEAM = "Nuln Engineer";
const TANK = "nuln_steam_tank";

it("fields all five positions on the Nuln card without replacing the Dwarf roller", () => {
  expect(new Set(fixtureValue(rosterLineupArt(TEAM)).models)).toEqual(
    new Set(["nuln_lineman", "nuln_catcher", "nuln_blunderbuss", "nuln_pigeon_bomber", TANK])
  );
  expect(modelFor("Dwarf", "Deathroller")).toBe("deathroller");
  expect(ballGrip(TANK, "pass/se/8")).toBeUndefined();
});

it("releases from the Nuln Lineman's throwing hand at frame eight", () => {
  expect(ballGrip("nuln_lineman", "pass/e/8", "m")).toEqual({ x: 8.21, y: -36.25 });
});
