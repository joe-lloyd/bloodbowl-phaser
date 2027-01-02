import { expect, it } from "vitest";
import { ballGrip } from "../../../src/game/elements/ballGrip";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { rosterLineupArt } from "../../../src/game/presentation/rosterLineup";
import { fixtureValue } from "../../../src/testing/fixtureValue";

const HUNTER = "kurnous_wild_hunter";

it("shows the Hunters and four beasts on the Kurnous card", () => {
  expect(new Set(fixtureValue(rosterLineupArt("Kurnous")).models)).toEqual(
    new Set([HUNTER, "kurnous_bear", "kurnous_boar", "kurnous_wolf", "kurnous_kurnocervus"])
  );
});

it.each([
  { body: "f", x: -1.7, y: -34.5 },
  { body: "m", x: -2.3, y: -34.7 },
])("keeps the saved Hunter $body and releases from that glove", ({ body, x, y }) => {
  const look = resolveLook(fixtureValue(layeredArt(HUNTER)), { body });
  expect(look.body).toBe(body);
  expect(ballGrip(HUNTER, "pass/se/8", look.body)).toEqual({ x, y });
});
