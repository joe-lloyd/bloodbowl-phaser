import { z } from "zod";
import { loadAudio } from "./audio";
import { parseJson } from "./json";

const frame = z.int().nonnegative();
const note = z.tuple([frame, frame, frame, z.number(), z.number()]);
const phrase = z.object({
  beats: z.int().min(1).max(8),
  effect: z.tuple([frame, frame]),
  byBeat: z.array(z.array(frame)),
});
const score = z.object({
  notes: z.array(note),
  plays: z.record(z.string(), phrase),
});

export type Note = z.infer<typeof note>;
export type Phrase = z.infer<typeof phrase>;
export type PlayScore = z.infer<typeof score> & { bank: AudioBuffer };

async function readScore(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
  return parseJson(await response.text(), score);
}

export async function loadPlayScore(
  ctx: AudioContext,
  folder: string
): Promise<PlayScore> {
  const path = `/assets/sounds/${folder}/plays`;
  const [book, bank] = await Promise.all([
    readScore(`${path}.json`),
    loadAudio(ctx, `${path}.mp3`),
  ]);
  return { ...book, bank };
}
