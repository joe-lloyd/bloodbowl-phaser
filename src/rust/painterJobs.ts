import { z } from "zod";

const bytes = z.custom<Uint8Array<ArrayBuffer>>((value) => value instanceof Uint8Array);

export const lookJobSchema = z.object({
  look: z.string(),
  files: z.array(z.string()),
  extras: z.array(z.string()),
});

const paintedLookSchema = z.object({
  width: z.number(),
  heights: z.instanceof(Uint32Array),
  pages: z.array(bytes),
  names: z.string(),
  rects: z.instanceof(Int32Array),
});

export const lookReplySchema = z.object({
  painted: paintedLookSchema.optional(),
  error: z.string().optional(),
  memory: z.number(),
});

export type LookJob = z.infer<typeof lookJobSchema>;
export type PaintedLook = z.infer<typeof paintedLookSchema>;
export type LookReply = z.infer<typeof lookReplySchema>;
