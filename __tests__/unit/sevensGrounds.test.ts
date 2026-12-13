import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { matchArtPath } from "../../src/game/presentation/matchStyle";

const stadium = "stadium";

it("reopens a seeded match on the same ground after other games", () => {
  const games = [1, 16, 1].map((seed) => matchArtPath(stadium, seed));
  expect(games).toEqual([
    "/stadium/grounds/crypt",
    "/stadium/grounds/forge",
    "/stadium/grounds/crypt",
  ]);
});

it("can draw every installed Sevens ground with both team colours", () => {
  const paths = Array.from({ length: 100 }, (_, seed) => matchArtPath(stadium, seed));
  const installed = readdirSync("public/stadium/grounds").map((name) => `/stadium/grounds/${name}`);
  expect(new Set(paths)).toEqual(new Set(installed));
  for (const path of installed) {
    expect(readdirSync(`public${path}`)).toEqual(
      expect.arrayContaining(["away.webp", "base.webp", "distance.webp", "home.webp"])
    );
  }
});

it("defaults to Crown Market for Sevens only", () => {
  expect(matchArtPath(stadium)).toBe("/stadium/grounds/fair");
  expect(matchArtPath("beach", 16)).toBe("/venues/beach");
  expect(matchArtPath("deathbowl", 16)).toBe("/venues/deathbowl");
});
