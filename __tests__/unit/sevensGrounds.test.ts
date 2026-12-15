import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { songForPitch } from "../../src/data/songs";
import { matchArtPath, matchPitch, pitchLighting } from "../../src/game/presentation/matchStyle";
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

const pair = ["base.webp", "home.webp", "away.webp"];
const arena = ["base.webp", "north.webp", "south.webp", "east.webp", "west.webp", "distance.webp"];
const outdoors = ["day", "night"];
const indoors = ["indoor"];
const grounds = {
  fair: outdoors, keep: outdoors, bloom: outdoors, crypt: outdoors, forge: indoors, spire: indoors,
};

it.each([
  [stadium, grounds, [...pair, "distance.webp"]],
  ["street", { street: outdoors }, pair],
  ["beach", { beach: outdoors }, pair],
  ["gutter-street", { "gutter-street": outdoors }, pair],
  ["gutter-sewer", { "gutter-sewer": indoors }, pair],
  ["deathbowl", { deathbowl: indoors }, arena],
] as const)("loads the right lighting and team layers for %s", (venue, expected, layers) => {
  const paths = new Set(Array.from({ length: 100 }, (_, seed) => matchArtPath(venue, seed)));
  for (const [ground, lighting] of Object.entries(expected)) {
    const variants = [...paths].filter((path) => path.split("/").includes(ground));
    expect(variants.map((path) => pitchLighting(path)).sort()).toEqual(lighting);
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
