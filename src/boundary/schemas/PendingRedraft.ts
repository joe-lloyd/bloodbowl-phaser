import { z } from "zod";
import type { PendingRedraft } from "../../types/Team";

const count = z.number().int().nonnegative();

export const pendingRedraftSchema: z.ZodType<PendingRedraft> = z.object({
  leagueId: z.string(),
  season: z.number().int().positive(),
  draftBudget: z.number().int().positive(),
  played: count,
  wins: count,
  draws: count,
});
