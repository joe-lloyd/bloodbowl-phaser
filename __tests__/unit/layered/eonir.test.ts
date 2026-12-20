import { fixtureValue } from "../../../src/testing/fixtureValue";
import { expect, it } from "vitest";
import { SECRET_NOT_READY, SECRET_ROSTERS } from "../../../src/data/secretLeague/secretRosters";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { catalogueLineup } from "../../../src/game/presentation/rosterLineup";

it("shows all three Eonir positions while the roster is a preview", () => {
  expect([...SECRET_ROSTERS.keys()]).not.toContain("Eonir");
  expect(SECRET_NOT_READY.get("Eonir")).toContain("Kithband Warrior: skill not in this game: Soul Weave");
  expect(SECRET_NOT_READY.get("Eonir")).toContain('Treekin: quantity "-"');
  expect(catalogueLineup("Eonir")?.models.slice(0, 3)).toEqual(["eonir_kithband", "eonir_treekin", "eonir_strider"]);
});

it.each([
  ["eonir_kithband", "m"],
  ["eonir_strider", "f"],
  ["eonir_treekin", "x"],
])("resolves new and retired looks to the sole %s body", (model, expected) => {
  const art = fixtureValue(layeredArt(model));
  expect(art.layered.options).toEqual([]);
  expect(resolveLook(art, undefined).body).toBe(expected);
  expect(resolveLook(art, { body: "m" }).body).toBe(expected);
  expect(resolveLook(art, { body: "f" }).body).toBe(expected);
});
