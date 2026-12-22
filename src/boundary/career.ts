import { z } from "zod";
import { SECRET_ROSTER_NAMES } from "../data/secretLeague/secretRosterNames";
import { RosterName } from "../types/Team";
import { browserStorage } from "../game/persistence/browserStorage";
import { actTwoSchema } from "./careerActTwo";

export const origins = ["Human", "Orc", "Elf", "Chaos cultist", "Necromancer", "Skaven", "Goblin", "Wood Elf"] as const;
export const talents = ["Dodge", "Block", "Sure Hands"] as const;

export const finalWhistle = 19;

const loss = z.object({ number: z.number(), name: z.string() });
const result = z.object({
  side: z.enum(["us", "them", "draw"]),
  scorer: z.string(),
  number: z.number(),
  turns: z.number(),
  dead: z.array(loss),
  hurt: z.array(z.number()),
  standIns: z.array(z.number()).optional(),
  choice: z.number(),
  objective: z.object({ task: z.string(), met: z.boolean() }).optional(),
});

export const outings = ["Pip", "Wick", "Nell", "Brass", "Training", "Treatment", "Recruit"] as const;
export type Outing = typeof outings[number];
const week = z.object({
  days: z.array(z.enum(outings)).max(6),
  honest: z.boolean().optional(),
});

export const careerSchema = z.object({
  name: z.string().min(1),
  club: z.string().min(1),
  origin: z.enum(origins),
  gender: z.enum(["Male", "Female"]).optional(),
  talent: z.enum(talents),
  crew: z.enum([...Object.values(RosterName), ...SECRET_ROSTER_NAMES]),
  week: week.optional(),
  results: z.array(result).max(finalWhistle),
  actTwo: actTwoSchema.optional(),
});

export type Career = z.infer<typeof careerSchema>;
export type Result = z.infer<typeof result>;

export const storedCareer = z.union([careerSchema, z.object({ lowWard: careerSchema }).transform(data => data.lowWard)]);

export function encodeCareer(run: Career) {
  return run.week ? { lowWard: run } : run;
}

export function activeKey(uid: string | null) {
  return uid ? "low-ward-active-" + uid : "low-ward-act-1";
}

export function loadCareer(uid: string | null): Career | null {
  try {
    const raw = browserStorage()?.getItem(activeKey(uid));
    return raw ? storedCareer.parse(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
