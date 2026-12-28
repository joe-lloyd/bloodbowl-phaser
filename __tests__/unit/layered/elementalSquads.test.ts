import { expect, it } from "vitest";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const SQUADS = ["Air", "Earth", "Fire", "Water"] as const;
const lineup = (squad: (typeof SQUADS)[number]) => new Set(fixtureValue(rosterLineupArt(`Elemental - ${squad}`)).models);

it("never shares a player's art between two Elemental teams", () => {
  const shown = SQUADS.flatMap((squad) => [...lineup(squad)]);
  expect(shown).toHaveLength(20);
  expect(new Set(shown).size).toBe(20);
});

