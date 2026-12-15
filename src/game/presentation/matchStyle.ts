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

export function matchPitch(venue: Venue, seed?: number): Pitch {
  if (venue !== "stadium") return venue;
  if (seed === undefined) return "fair";
  const random = seededRandom(`stadium-${String(seed)}`);
  return GROUNDS[Math.floor(random() * GROUNDS.length)] ?? GROUNDS[0];
}

export function matchArtPath(venue: Venue, seed?: number): string {
  if (venue !== "stadium" || seed === undefined) return venueArtPath(venue);
  return `/stadium/grounds/${matchPitch(venue, seed)}`;
}
