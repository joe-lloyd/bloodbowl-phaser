import { z } from "zod";

export const rivalRequestSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("open"),
    opening: z.enum(["fresh", "resume"]),
    text: z.string(),
    level: z.string(),
    seed: z.number(),
  }),
  z.object({ kind: z.literal("deed"), deed: z.string() }),
  z.object({ kind: z.literal("resync"), state: z.string() }),
  z.object({ kind: z.literal("accepted") }),
  z.object({ kind: z.literal("choose"), id: z.number(), checksum: z.string() }),
]);

export type RivalRequest = z.infer<typeof rivalRequestSchema>;

export const rivalReplySchema = z.object({
  id: z.number(),
  lost: z.boolean(),
  choice: z.string().optional(),
});

export type RivalReply = z.infer<typeof rivalReplySchema>;
