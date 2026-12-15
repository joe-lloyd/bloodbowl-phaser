import { expect, it } from "vitest";
import stadium from "../../public/stadium/grounds/fair/meta.json";
import beach from "../../public/venues/beach/meta.json";
import deathbowl from "../../public/venues/deathbowl/meta.json";
import sewer from "../../public/venues/gutter-sewer/meta.json";
import market from "../../public/venues/gutter-street/meta.json";
import street from "../../public/venues/street/meta.json";
import { parseStadiumMeta } from "../../src/boundary/stadium";
import { pixelToGrid } from "../../src/game/elements/GridUtils";
import { groundSprites } from "../../src/game/presentation/groundMotion";
import { isInsideLayout, PITCH_LAYOUTS } from "../../src/game/variants/pitchLayouts";

it.each([
  ["beach", "beach", beach],
  ["street", "street", street],
  ["gutter-sewer", "gutter-sewer", sewer],
  ["gutter-street", "gutter-street", market],
  ["deathbowl", "deathbowl", deathbowl],
  ["forge", "stadium", stadium],
  ["keep", "stadium", stadium],
  ["bloom", "stadium", stadium],
] as const)("keeps %s background motion off playable squares", (ground, venue, raw) => {
  const meta = parseStadiumMeta(raw);
  const { origin, width, height } = meta.sizes.lo;
  const sprites = groundSprites(ground, meta);
  expect(groundSprites(`${ground}/night`, meta)).toEqual(sprites);
  expect(groundSprites(`${ground}/day`, meta)).toEqual(sprites);
  expect(sprites.length).toBeGreaterThan(0);
  for (const sprite of sprites) {
    expect(sprite.x).toBeGreaterThanOrEqual(0);
    expect(sprite.x).toBeLessThan(width);
    expect(sprite.y).toBeGreaterThanOrEqual(0);
    expect(sprite.y).toBeLessThan(height);
  }
  const onPitch = sprites
    .map(({ x, y, pose }) => ({ ...pixelToGrid(x - origin[0], y - origin[1]), pose }))
    .filter((square) => isInsideLayout(PITCH_LAYOUTS[venue], square));
  for (const { x, y, pose } of onPitch) {
    expect(ground).toBe("gutter-sewer");
    expect(pose).toBe("water");
    expect(PITCH_LAYOUTS["gutter-sewer"].obstacles).toContainEqual({ x, y, kind: "sewer-pit" });
  }
});
