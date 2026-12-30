import { expect, it } from "vitest";
import { SECRET_POSITION_MODELS } from "../../../src/data/secretLeague/secretRosters";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const LINE = "savage_orc_lineman";

it("shows the floodplain squad and keeps the shared Troll art on the Troll roster", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Savage Orc")).models)).toEqual(
    new Set([LINE, "savage_orc_blocker", "savage_orc_blitzer", "savage_troglodyte", "savage_river_troll"])
  );
  expect(SECRET_POSITION_MODELS["Troll"]).toMatchObject({ Trolls: "troll", "River Troll": "river_troll" });
});

it("uses the saved Lineman body for the portrait and throwing hand", () => {
  const art = fixtureValue(layeredArt(LINE));
  expect(resolveLook(art, undefined).body).toBe("m");
  const saved = resolveLook(art, { body: "f" });
  expect(saved.body).toBe("f");
  expect(ballGrip(LINE, "pass/s/8", saved.body)).toEqual({ x: -19.1, y: -42.5 });
  expect(ballGrip(LINE, "pass/s/8")).toEqual({ x: -19, y: -38.4 });
});
