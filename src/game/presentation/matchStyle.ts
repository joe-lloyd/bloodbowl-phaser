import { seededRandom } from "./layered/looks.ts";
import type { Venue } from "../variants/pitchLayouts";

export const MATCH_STYLE = {
  stadiumPath: "/stadium/grounds/fair",

  venuePath: "/venues",

  spritePath: "/sprites/bloodbowl",

  background: 0x0b0805,
} as const;

export function venueArtPath(venue: Venue): string {
  return venue === "stadium"
    ? MATCH_STYLE.stadiumPath
    : `${MATCH_STYLE.venuePath}/${venue}`;
}

const GROUNDS = ["fair", "forge", "crypt", "keep", "bloom", "spire"] as const;

export type Pitch = Exclude<Venue, "stadium"> | (typeof GROUNDS)[number];

const NIGHT_ORIGINALS = new Set([
  "forge",
  "crypt",
  "spire",
  "street",
  "gutter-sewer",
  "deathbowl",
]);

export function isNightArt(path: string): boolean {
  const folder = path.split("/").at(-1) ?? "";
  return folder === "night" || NIGHT_ORIGINALS.has(folder);
}

export function matchPitch(venue: Venue, seed?: number): Pitch {
  if (venue !== "stadium") return venue;
  if (seed === undefined) return "fair";
  const random = seededRandom(`stadium-${String(seed)}`);
  return GROUNDS[Math.floor(random() * GROUNDS.length)] ?? GROUNDS[0];
}

export function matchArtPath(venue: Venue, seed?: number): string {
  if (seed === undefined) return venueArtPath(venue);
  const pitch = matchPitch(venue, seed);
  const root = venue === "stadium" ? `/stadium/grounds/${pitch}` : venueArtPath(venue);
  const lighting = seededRandom(`lighting-${String(seed)}`)() < 0.5 ? "day" : "night";
  const original = isNightArt(root) ? "night" : "day";
  return lighting === original ? root : `${root}/${lighting}`;
}
