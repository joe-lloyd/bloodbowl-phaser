import { z } from "zod";

const count = z.number().int().nonnegative();
const bytes = z.custom<Uint8Array<ArrayBuffer>>((value) => value instanceof Uint8Array);

export const paintJobSchema = z.object({
  body: z.string(),
  moves: z.boolean(),
  size: count,
  scale: z.number().positive(),
  colors: z.object({ primary: count, secondary: count }),
});

export const paintReplySchema = z.object({
  size: z.number().positive(),
  pages: z.array(z.object({ width: count, height: count, pixels: bytes })),
  names: z.array(z.string()),
  rects: z.instanceof(Int32Array),
});

export type PaintJob = z.infer<typeof paintJobSchema>;
export type PaintReply = z.infer<typeof paintReplySchema>;
