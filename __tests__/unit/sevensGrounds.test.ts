import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { songForPitch } from "../../src/data/songs";
import { matchArtPath, matchPitch } from "../../src/game/presentation/matchStyle";
import type { Venue } from "../../src/game/variants/pitchLayouts";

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

const songOn = (venue: Venue, seed?: number) => songForPitch(matchPitch(venue, seed))?.folder;

it("plays a distinct song for each of the eleven pitches", () => {
  expect(matchArtPath(stadium, 1)).toBe("/stadium/grounds/crypt");
  expect(matchArtPath(stadium, 16)).toBe("/stadium/grounds/forge");
  expect({
    graves: songOn(stadium, 1),
    forge: songOn(stadium, 16),
    bloom: songOn(stadium, 5),
    keep: songOn(stadium, 0),
    spire: songOn(stadium, 8),
    crownMarket: songOn(stadium),
    beach: songOn("beach", 16),
    market: songOn("gutter-street", 16),
    sewer: songOn("gutter-sewer", 16),
    deathbowl: songOn("deathbowl", 16),
    street: songOn("street", 16),
  }).toEqual({
    graves: "cathedral-end",
    forge: "slag-and-thunder",
    bloom: "petal-slipstream",
    keep: "tuskhold-march",
    spire: "hollow-moon",
    crownMarket: "mirage-engine",
    beach: "pinball-wizardry",
    market: "low-tide-larceny",
    sewer: "iron-drive",
    deathbowl: "red-card-requiem",
    street: "last-orders",
  });
});
