import { z } from "zod";
import { parseJson } from "./json";

const KEY_PREFIX = "bloodbowl_account_competitions_";

const mirrorSchema = z.object({
  docs: z.record(z.string(), z.unknown()),
  synced: z.record(z.string(), z.string()),
  pending: z.array(z.string()),
  conflicts: z.array(z.string()),
  pulledAt: z.number().nullable(),
});

export type CompetitionMirror = z.infer<typeof mirrorSchema>;

function emptyCompetitionMirror(): CompetitionMirror {
  return { docs: {}, synced: {}, pending: [], conflicts: [], pulledAt: null };
}

export function readCompetitionMirror(uid: string): CompetitionMirror {
  try {
    const text = localStorage.getItem(KEY_PREFIX + uid);
    return text === null ? emptyCompetitionMirror() : parseJson(text, mirrorSchema);
  } catch (error) {
    console.error("Failed to read the competitions kept on this device:", error);
    return emptyCompetitionMirror();
  }
}

export function writeCompetitionMirror(uid: string, mirror: CompetitionMirror): void {
  try {
    localStorage.setItem(KEY_PREFIX + uid, JSON.stringify(mirror));
  } catch (error) {
    console.error("Failed to keep the competitions on this device:", error);
  }
}
