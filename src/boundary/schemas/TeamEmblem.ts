import { z } from "zod";
import {
  EMBLEM_CHARGES,
  EMBLEM_PATTERNS,
  EMBLEM_SHAPES,
  EMBLEM_SIZES,
  type EmblemInk,
  type TeamEmblem,
} from "../../types/Emblem";

const emblemInkSchema: z.ZodType<EmblemInk> = z.union([z.number(), z.literal("primary"), z.literal("secondary")]);

export const teamEmblemSchema: z.ZodType<TeamEmblem> = z.looseObject({
  shape: z.enum(EMBLEM_SHAPES),
  pattern: z.enum(EMBLEM_PATTERNS),
  charge: z.enum(EMBLEM_CHARGES),
  size: z.enum(EMBLEM_SIZES),
  letters: z.string(),
  field: emblemInkSchema,
  division: emblemInkSchema,
  ink: emblemInkSchema,
  trim: emblemInkSchema,
});
