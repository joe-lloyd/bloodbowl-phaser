import { z } from "zod";
import { SECRET_ROSTER_NAMES } from "../data/secretLeague/secretRosterNames";
import { RosterName } from "../types/Team";
import { browserStorage } from "../game/persistence/browserStorage";

export const origins = ["Human", "Orc", "Elf", "Chaos cultist", "Necromancer"] as const;
export const talents = ["Dodge", "Block", "Sure Hands"] as const;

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
});

const schema = z.object({
  name: z.string().min(1),
  club: z.string().min(1),
  origin: z.enum(origins),
  gender: z.enum(["Male", "Female"]).optional(),
  talent: z.enum(talents),
  crew: z.enum([...Object.values(RosterName), ...SECRET_ROSTER_NAMES]),
  results: z.array(result).max(7),
});

export type Career = z.infer<typeof schema>;
export type Result = z.infer<typeof result>;

const key = "low-ward-act-1";

export function loadCareer(): Career | null {
  try {
    const raw = browserStorage()?.getItem(key);
    return raw ? schema.parse(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function storeCareer(run: Career | null): boolean {
  try {
    const storage = browserStorage();
    if (!storage) return false;
    if (run) storage.setItem(key, JSON.stringify(run));
    else storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
