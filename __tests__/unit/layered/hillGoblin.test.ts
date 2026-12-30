import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const line = "hill_goblin";
const blocker = "hill_goblin_blocker";
const troll = "hill_stone_troll";

it("shows the five Hill Goblin positions on the picker and saved roster", () => {
  const positions = {
    "Hill Goblins": line,
    Troglagobs: "troglagob",
    "Fire Kobold": "fire_kobold",
    "Hill Goblin Blocker": blocker,
    "Stone Troll": troll,
  };
  expect(SECRET_POSITION_MODELS["Hill Goblin"]).toEqual(positions);
  expect(new Set(fixtureValue(rosterLineupArt("Hill Goblin")).models)).toEqual(new Set(Object.values(positions)));
});

it.each([line, blocker])("keeps a saved female Goblin body when switching to %s", (model) => {
  const art = fixtureValue(layeredArt(model));
  expect(resolveLook(art, { body: "f", hair: "retired" }).body).toBe("f");
  expect(resolveLook(art, undefined).body).toBe("m");
});

it.each([
  { model: line, body: "m", x: 7.2741, y: -5.1268 },
  { model: line, body: "f", x: 6.09135, y: -12.32095 },
  { model: blocker, body: "m", x: 8.70605, y: -3.1105 },
  { model: blocker, body: "f", x: 3.51355, y: -8.62075 },
  { model: troll, body: "m", x: 10.9742, y: -41.42635 },
  { model: "fire_kobold", body: "m", x: 6.94325, y: -3.78095 },
  { model: "troglagob", body: "m", x: 6.1519, y: -6.7642 },
])("releases from the fitted right hand of $model $body", ({ model, body, x, y }) => {
  const hand = fixtureValue(ballGrip(model, "pass/e/8", body));
  expect(hand.x).toBeCloseTo(x, 2);
  expect(hand.y).toBeCloseTo(y, 2);
});
