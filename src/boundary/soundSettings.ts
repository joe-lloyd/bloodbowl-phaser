import { z } from "zod";
import { songs } from "../data/songs";
import { parseJson } from "./json";

const level = (fallback: number) =>
  z
    .number()
    .transform((value) => Math.min(1, Math.max(0, value)))
    .catch(fallback);

const soundSettingsSchema = z.object({
  song: z.enum(songs.map(({ folder }) => folder)).catch(songs[0].folder),
  musicalPlays: z.boolean().catch(true),
  muted: z.boolean().catch(false),
  volume: level(0.7),
  effects: level(1),
  music: level(0.35),
  voices: level(1),
});

export type SoundSettings = z.infer<typeof soundSettingsSchema>;

export function parseSoundSettings(text: string): SoundSettings {
  return parseJson(text, soundSettingsSchema);
}
