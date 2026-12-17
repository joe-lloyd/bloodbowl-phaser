import { finalWhistle } from "./career";
import { z } from "zod";
import { browserStorage } from "../game/persistence/browserStorage";

export const reactions = ["nod", "lean", "hop", "startle", "sink"] as const;
export const gestures = ["talk", ...reactions, "off"] as const;
export const moods = ["neutral", "quiet", "fired"] as const;
export type Mood = typeof moods[number];
export type Pose = typeof gestures[number] | "quiet" | "fired";

interface Action<T> { gesture: T; mood?: Mood | undefined }
type Reaction = typeof reactions[number];
export function splitPose(pose: Reaction | "quiet" | "fired", mood?: Mood): Action<Reaction>;
export function splitPose(pose: Pose, mood?: Mood): Action<typeof gestures[number]>;
export function splitPose(pose: Pose, mood?: Mood): Action<typeof gestures[number]> {
  if (pose === "fired") return { gesture: "hop", mood: mood ?? pose };
  if (pose === "quiet") return { gesture: "sink", mood: mood ?? pose };
  return { gesture: pose, mood };
}

export const goals = ["Score a touchdown", "Score with a specific player", "Keep them out", "Win the drive", "Win without casualties"] as const;
const person = z.union([z.literal(-1), z.number().int().min(5).max(14)]);
const mood = z.enum(moods).optional();
const actor = z.object({ id: person, gesture: z.enum([...gestures, "quiet", "fired"]), mood })
  .transform(a => ({ id: a.id, ...splitPose(a.gesture, a.mood) }));
const reply = z.object({ label: z.string().max(36), reaction: z.string().max(180), tone: z.enum(reactions).optional(), mood });
const answer = reply.extend({
  tone: z.enum([...reactions, "quiet", "fired"]).optional(),
}).transform((a): z.infer<typeof reply> => {
  const action = a.tone && splitPose(a.tone, a.mood);
  return { ...a, tone: action?.gesture, mood: action?.mood ?? a.mood };
});
const line = z.object({
  place: z.number().int().min(0).max(9),
  cast: z.array(actor).min(1).max(3),
  speaker: person,
  text: z.string().max(240),
  alias: z.string().max(32),
  source: z.number().int().nonnegative().nullable(),
  answers: z.array(answer).length(2).nullable(),
}).refine(l => new Set(l.cast.map(a => a.id)).size === l.cast.length &&
  l.cast.some(a => a.id === l.speaker && a.gesture !== "off"));

const challenge = z.object({
  goal: z.enum(goals),
  call: z.string().max(64).default(""),
  number: z.number().int().min(1).max(7),
  turns: z.number().int().min(1).max(6),
  rerolls: z.number().int().min(0).max(5),
});
const draft = z.object({
  title: z.string().max(64),
  index: z.number().int().min(0).max(finalWhistle),
  lines: z.array(line).min(1).max(100),
  challenge: challenge.nullable(),
}).refine(d => !d.challenge || (d.index < finalWhistle && d.challenge.number <= ([3,4,5,6,6][d.index] ?? 7)));

export type Direction = z.infer<typeof draft>;
export type Cue = z.infer<typeof line>;
export type Challenge = z.infer<typeof challenge>;

function key(uid: string | null, index: number, version: string) {
  return ["low-ward-direction", uid ?? "guest", index, version].join(":");
}

export function parseDirection(raw: string, index: number) {
  try {
    const data = draft.parse(JSON.parse(raw));
    return data.index === index ? data : null;
  } catch {
    return null;
  }
}

export function readDirection(uid: string | null, index: number, version: "draft" | "live") {
  try {
    const raw = browserStorage()?.getItem(key(uid, index, version));
    return raw ? parseDirection(raw, index) : null;
  } catch {
    return null;
  }
}

export function saveDirection(uid: string | null, data: Direction, version: "draft" | "live" | "restore") {
  try {
    const storage = browserStorage();
    if (!storage) return false;
    if (version === "restore") storage.removeItem(key(uid, data.index, "live"));
    else storage.setItem(key(uid, data.index, version), JSON.stringify(draft.parse(data)));
    return true;
  } catch {
    return false;
  }
}
