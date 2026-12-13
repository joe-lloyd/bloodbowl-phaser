export const songs = [
  { title: "Iron Drive", folder: "iron-drive", bpm: 150 },
  { title: "Red Card Requiem", folder: "red-card-requiem", bpm: 168 },
  { title: "Mirage Engine", folder: "mirage-engine", bpm: 156 },
  { title: "Pinball Wizardry", folder: "pinball-wizardry", bpm: 168 },
  { title: "Cathedral End", folder: "cathedral-end", bpm: 132 },
] as const;

export type Song = (typeof songs)[number];

export function songFor(folder: string): Song {
  return songs.find((song) => song.folder === folder) ?? songs[0];
}
