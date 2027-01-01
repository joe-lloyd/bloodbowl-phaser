import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

it("keeps the Giant Hand's scuttle, carry and release sockets separate", () => {
  const hand = "giant_hand";
  expect(fixtureValue(layeredArt(hand)).animations).toMatchObject({ run: 20, run_ball: 20, pass: 18 });
  expect(ballGrip(hand, "run/e/8")).toEqual({ x: -10.9, y: -1.1 });
  expect(ballGrip(hand, "run_ball/e/8")).toEqual({ x: -3.8, y: -0.7 });
  expect(ballGrip(hand, "pass/e/8")).toEqual({ x: -1.1, y: -4.2 });
});

it("uses the tailor's builds only for the Flesh Golem roster", () => {
  const models = fixtureValue(rosterLineupArt("Flesh Golem")).models;
  expect(new Set(models)).toEqual(new Set(["tailor_zombie", "giant_hand", "patchwork_man", "tailor_flesh_golem"]));
  expect(ballGrip("flesh_golem", "pass/e/8")).toBeUndefined();
  expect(ballGrip("tailor_zombie", "pass/e/8", "f")).toEqual({ x: 14.2, y: -31.6 });
  expect(ballGrip("tailor_zombie", "pass/e/8", "m")).toEqual({ x: 14.4, y: -31.4 });
});

it.each([["giant_hand", "x"], ["patchwork_man", "m"], ["tailor_flesh_golem", "m"]])(
  "resolves the stored body for %s",
  (model, body) => {
    const art = fixtureValue(layeredArt(model));
    expect(resolveLook(art, { body })).toEqual(resolveLook(art, undefined));
  }
);
