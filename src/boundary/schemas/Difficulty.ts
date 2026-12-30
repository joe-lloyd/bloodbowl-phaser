import { z } from "zod";
import type { Difficulty } from "../../game/difficulty";

export const difficultySchema: z.ZodType<Difficulty> = z.union([
  z.literal("standard"),
  z.literal("hard"),
  z.literal("legend"),
]);
