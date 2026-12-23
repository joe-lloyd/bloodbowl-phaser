import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const OWN = ["bomber", "necrotect", "scorpion", "skeleton", "stalker"].map((name) => `lybaras_${name}`);
const lineup = (roster: Parameters<typeof rosterLineupArt>[0]) => fixtureValue(rosterLineupArt(roster)).models;

it("shows Lybaras' own five players", () => {
  expect([...new Set(lineup("Lybaras"))].sort()).toEqual(OWN);
});

it.each(["Shambling Undead", "Dust Goblin"] as const)("leaves %s with its own players", (roster) => {
  expect(lineup(roster).filter((model) => OWN.includes(model))).toEqual([]);
});

it("keeps the scorpion's creature body whatever body a save asks for", () => {
  expect(resolveLook(fixtureValue(layeredArt("lybaras_scorpion")), { body: "f" }).body).toBe("x");
});

it("gives a ball hand to everyone except the Necrotect, who has No Ball", () => {
  const carriers = OWN.filter((model) => ballGrip(model, "run/e/0", model === "lybaras_scorpion" ? "x" : "m"));
  expect(carriers).toEqual(OWN.filter((model) => model !== "lybaras_necrotect"));
});

it("lays a fallen Necrotect on his square", () => {
  const { x, y } = groundShift("lybaras_necrotect/m", "fall/se/15");
  expect(Math.hypot(x, y)).toBeGreaterThan(5);
});
