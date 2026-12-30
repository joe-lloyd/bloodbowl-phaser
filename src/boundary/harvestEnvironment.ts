import { z } from "zod";

const environmentSchema = z.object({ HARVEST_OUT: z.string().optional() });

export function harvestOutputDirectory(): string {
  return environmentSchema.parse(process.env).HARVEST_OUT ?? "rust-recordings/harvest";
}
