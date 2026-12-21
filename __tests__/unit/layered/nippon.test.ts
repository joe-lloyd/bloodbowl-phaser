import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const positions = ["nippon_ashigaru", "nippon_samurai", "nippon_ninja"];

it("shows every playable Nippon position in the roster lineup", () => {
  const lineup = fixtureValue(rosterLineupArt("Nippon"));
  expect(lineup.models).toHaveLength(7);
  expect(new Set(lineup.models)).toEqual(new Set([...positions, "warrior_monk"]));
});

it.each(positions)("uses the saved %s body for the art and pass release", (model) => {
  const art = fixtureValue(layeredArt(model));
  for (const body of ["m", "f"]) {
    expect(resolveLook(art, { body }).body).toBe(body);
    expect(fixtureValue(ballGrip(model, "pass/se/8", body)).y).toBeLessThan(0);
  }
  expect(ballGrip(model, "pass/se/8", "f")).not.toEqual(ballGrip(model, "pass/se/8", "m"));
});

it("keeps the single Warrior Monk grip when an older player has no body choice", () => {
  const art = fixtureValue(layeredArt("warrior_monk"));
  expect(resolveLook(art, undefined).body).toBe("m");
  expect(ballGrip("warrior_monk", "pass/se/8")).toEqual({ x: -8.2, y: -36.9 });
});
