import type { Pitch } from "../game/presentation/matchStyle";

export const songs = [
  { title: "Iron Drive", folder: "iron-drive", bpm: 150, pitch: "gutter-sewer", place: "Sewer" },
  { title: "Red Card Requiem", folder: "red-card-requiem", bpm: 168, pitch: "deathbowl", place: "Deathbowl" },
  { title: "Mirage Engine", folder: "mirage-engine", bpm: 156, pitch: "fair", place: "Crown Market" },
  { title: "Pinball Wizardry", folder: "pinball-wizardry", bpm: 168, pitch: "beach", place: "Beach" },
  { title: "Cathedral End", folder: "cathedral-end", bpm: 132, pitch: "crypt", place: "Graves" },
  { title: "Petal Slipstream", folder: "petal-slipstream", bpm: 144, pitch: "bloom", place: "Petal Court" },
  { title: "Slag and Thunder", folder: "slag-and-thunder", bpm: 132, pitch: "forge", place: "The Crucible" },
  { title: "Hollow Moon", folder: "hollow-moon", bpm: 150, pitch: "spire", place: "Black Crescent" },
  { title: "Tuskhold March", folder: "tuskhold-march", bpm: 150, pitch: "keep", place: "Tuskhold" },
  { title: "Last Orders", folder: "last-orders", bpm: 132, pitch: "street", place: "Lantern Row" },
  { title: "Low Tide Larceny", folder: "low-tide-larceny", bpm: 120, pitch: "gutter-street", place: "Low Water Market" },
  { title: "Copper Serpent", folder: "copper-serpent", bpm: 150, pitch: null, place: "Bonus track" },
  { title: "Negative Voltage", folder: "negative-voltage", bpm: 128, pitch: null, place: "Bonus track" },
] as const satisfies readonly { title: string; folder: string; bpm: number; pitch: Pitch | null; place: string }[];

export type Song = (typeof songs)[number];

export function songFor(folder: string): Song {
  return songs.find((song) => song.folder === folder) ?? songs[0];
}

export function songForPitch(pitch: Pitch): Song | undefined {
  return songs.find((song) => song.pitch === pitch);
}
