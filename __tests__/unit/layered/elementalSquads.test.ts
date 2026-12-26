import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { groundShift } from "../../../src/game/presentation/groundContact";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { catalogueLineup, rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const SQUADS = ["Air", "Earth", "Fire"] as const;
const PLAYERS = ["earth", "water", "fire", "air", "incarnate"];
const lineup = (squad: (typeof SQUADS)[number]) => new Set(fixtureValue(rosterLineupArt(`Elemental - ${squad}`)).models);

it.each(["Earth", "Fire"] as const)("shows the %s roster's own five players", (squad) => {
  expect(lineup(squad)).toEqual(new Set(PLAYERS.map((player) => `elemental${squad.toLowerCase()}_${player}`)));
});

it("never shares a player's art between two Elemental teams", () => {
  const water = new Set(catalogueLineup("Elemental - Water")?.models);
  expect(water).toEqual(new Set(PLAYERS.map((player) => `elementalwater_${player}`)));
  const shown = [...SQUADS.flatMap((squad) => [...lineup(squad)]), ...water];
  expect(shown).toHaveLength(20);
  expect(new Set(shown).size).toBe(20);
});

const BUILDS = [
  ...["elementalearth", "elementalfire", "elementalwater"].flatMap((squad) => PLAYERS.map((player) => ({ model: `${squad}_${player}`, build: "x" }))),
  ...["earth", "water", "fire", "incarnate"].map((player) => ({ model: `elementalair_${player}`, build: "m" })),
];

it.each(BUILDS)("draws $model with his one body, holds the ball and lies on his square", ({ model, build }) => {
  const { body } = resolveLook(fixtureValue(layeredArt(model)), { body: "m" });
  expect(body).toBe(build);
  expect(fixtureValue(ballGrip(model, "pass/se/8", body)).y).toBeLessThan(0);
  const down = groundShift(`${model}/${body}`, "fall/se/15");
  expect(Math.hypot(down.x, down.y)).toBeGreaterThan(5);
  expect(groundShift(`${model}/${body}`, "idle/se/0")).toEqual({ x: 0, y: 0 });
});
