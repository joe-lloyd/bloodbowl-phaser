import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { songForPitch } from "../../src/data/songs";
import { isNightArt, matchArtPath, matchPitch } from "../../src/game/presentation/matchStyle";
import type { Venue } from "../../src/game/variants/pitchLayouts";

const stadium = "stadium";

it("reopens a seeded match on the same ground after other games", () => {
  const games = [2, 1, 2].map((seed) => matchArtPath(stadium, seed));
  expect(games).toEqual([
    "/stadium/grounds/crypt/day",
    "/stadium/grounds/crypt",
    "/stadium/grounds/crypt/day",
  ]);
});

const stadiums = readdirSync("public/stadium/grounds").map((name) => `/stadium/grounds/${name}`);
const pair = ["base.webp", "home.webp", "away.webp"];
const arena = ["base.webp", "north.webp", "south.webp", "east.webp", "west.webp", "distance.webp"];

it.each([
  [stadium, stadiums, [...pair, "distance.webp"]],
  ["street", ["/venues/street"], pair],
  ["beach", ["/venues/beach"], pair],
  ["gutter-street", ["/venues/gutter-street"], pair],
  ["gutter-sewer", ["/venues/gutter-sewer"], pair],
  ["deathbowl", ["/venues/deathbowl"], arena],
] as const)("loads both lighting variants with all team layers for %s", (venue, grounds, layers) => {
  const paths = new Set(Array.from({ length: 100 }, (_, seed) => matchArtPath(venue, seed)));
  expect(paths.size).toBe(grounds.length * 2);
  for (const ground of grounds) {
    const variants = [...paths].filter((path) => path.startsWith(ground));
    expect(variants.map((path) => isNightArt(path))).toEqual(expect.arrayContaining([false, true]));
  }
  for (const path of paths) {
    expect(readdirSync(`public${path}`)).toEqual(expect.arrayContaining([...layers]));
  }
});

it("defaults to Crown Market for Sevens only", () => {
  expect(matchArtPath(stadium)).toBe("/stadium/grounds/fair");
  expect(matchArtPath("beach")).toBe("/venues/beach");
  expect(matchArtPath("beach", 16)).toBe("/venues/beach/night");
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
