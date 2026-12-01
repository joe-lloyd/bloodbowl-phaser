import { z } from "zod";

const counts = z.record(z.string(), z.number());

const policyUse = z.object({
  matches: z.number(),
  actions: counts,
  skills: counts,
});
export type PolicyUse = z.infer<typeof policyUse>;

const blockUse = z.object({
  block: z.string(),
  candidate: policyUse,
  frozen: policyUse,
});
export type BlockUse = z.infer<typeof blockUse>;

export const varietyFileSchema = z.object({
  format: z.literal("bb7-variety"),
  rosters: z.record(z.string(), z.array(blockUse)),
});
export type VarietyFile = z.infer<typeof varietyFileSchema>;
