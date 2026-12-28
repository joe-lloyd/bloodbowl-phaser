import { z } from "zod";

const goneMatchesSchema = z.object({ matches: z.record(z.string(), z.number()) });

export type GoneMatches = Readonly<Record<string, number>>;

export function readGoneMatches(stored: unknown): GoneMatches {
  const parsed = goneMatchesSchema.safeParse(stored);
  return parsed.success ? parsed.data.matches : {};
}
