import { expect, it } from "vitest";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { modelFor } from "../../../src/game/presentation/playerArt";
import { fixtureValue } from "../../../src/testing/fixtureValue";

it.each([
  ["Nuln Engineer", "Linemen", "nuln_lineman"],
  ["Nuln Engineer", "Catchers", "nuln_catcher"],
  ["Nuln Engineer", "Blunderbuss", "nuln_blunderbuss"],
  ["Ninja Halfling", "Halflings", "ninjafling_halfling"],
  ["Ninja Halfling", "Komusubi Halfling", "ninjafling_komusubi"],
  ["Ninja Halfling", "Ninja Halfling", "ninjafling_ninja"],
])("keeps the saved body of %s %s when switching to team art", (roster, position, key) => {
  const model = modelFor(roster, position);
  expect(model).toBe(key);
  const art = fixtureValue(layeredArt(model));
  expect(resolveLook(art, { body: "f" }).body).toBe("f");
  expect(resolveLook(art, undefined).body).toBe("m");
});
