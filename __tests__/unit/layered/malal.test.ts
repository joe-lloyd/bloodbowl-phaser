import { expect, it } from "vitest";
import { SECRET_NOT_READY, SECRET_ROSTERS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { catalogueLineup } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

it("shows both Renegades and the Beast while the roster stays a preview", () => {
  expect([...SECRET_ROSTERS.keys()]).not.toContain("Malal");
  expect(SECRET_NOT_READY.get("Malal")).toContain('Beast of Malal: quantity "*"');
  const lineup = fixtureValue(catalogueLineup("Malal"));
  const shown = lineup.models.map((model, index) => `${model}/${resolveLook(fixtureValue(layeredArt(model)), lineup.appearances?.[index]).body}`);
  expect(shown).toHaveLength(7);
  expect(new Set(shown)).toEqual(new Set(["malal_renegade/m", "malal_renegade/f", "malal_beast/x"]));
});

it("holds the ball in each Renegade's own hand and never in a Beast's", () => {
  const release = (body: string) => fixtureValue(ballGrip("malal_renegade", "pass/se/8", body));
  expect(release("m")).not.toEqual(release("f"));
  expect(ballGrip("malal_beast", "run/se/0", "x")).toBeUndefined();
  expect(fixtureValue(layeredArt("malal_beast")).animations).not.toHaveProperty("pass");
});

