import { ironDrive } from "./catalog";

const opener = { title: "Iron Drive", folder: "iron-drive", bpm: 150 } as const;

export const songs = [
  opener,
  { title: "Red Card Requiem", folder: "red-card-requiem", bpm: 168 },
  { title: "Mirage Engine", folder: "mirage-engine", bpm: 156 },
  { title: "Pinball Wizardry", folder: "pinball-wizardry", bpm: 168 },
  { title: "Cathedral End", folder: "cathedral-end", bpm: 132 },
] as const;

export type Song = (typeof songs)[number];

export function layers(song: Song) {
  if (song === opener) {
    return ["lanterns-layered", "rush-layered", "overtime-layered"].map(
      (name) => ironDrive(name)
    );
  }
  return ["menu", "drive", "pressure"].map(
    (part) => `/assets/sounds/${song.folder}/${part}.mp3`
  );
}

export class Playlist {
  private remaining: Song[] = [...songs];
  private last: Song | undefined;

  take(): Song {
    if (this.remaining.length === 0) this.remaining = [...songs];
    const choices = this.remaining.filter((song) => song !== this.last);
    const next = this.last
      ? (choices[Math.floor(Math.random() * choices.length)] ?? opener)
      : opener;
    this.remaining = this.remaining.filter((song) => song !== next);
    this.last = next;
    return next;
  }
}
