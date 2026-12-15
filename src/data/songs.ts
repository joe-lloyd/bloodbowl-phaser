import type { Pitch } from "../game/presentation/matchStyle";

export const songs = [
  { title: "Iron Drive", folder: "iron-drive", bpm: 150, pitches: ["gutter-sewer"], place: "Sewer" },
  { title: "Red Card Requiem", folder: "red-card-requiem", bpm: 168, pitches: ["deathbowl"], place: "Deathbowl" },
  { title: "Mirage Engine", folder: "mirage-engine", bpm: 156, pitches: ["fair", "gutter-street"], place: "Market" },
  { title: "Pinball Wizardry", folder: "pinball-wizardry", bpm: 168, pitches: ["beach"], place: "Beach" },
  { title: "Cathedral End", folder: "cathedral-end", bpm: 132, pitches: ["crypt"], place: "Graves" },
] as const satisfies readonly { title: string; folder: string; bpm: number; pitches: readonly Pitch[]; place: string }[];

export type Song = (typeof songs)[number];

export function songFor(folder: string): Song {
  return songs.find((song) => song.folder === folder) ?? songs[0];
}

export function songForPitch(pitch: Pitch): Song | undefined {
  return songs.find((song) => song.pitches.some((p) => p === pitch));
}
