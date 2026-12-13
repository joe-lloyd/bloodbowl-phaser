import { z } from "zod";

const modeSchema = z.object({ DEV: z.boolean().optional() });

export function isViteDev(): boolean {
  const value: unknown = import.meta.env;
  return modeSchema.parse(value ?? {}).DEV === true;
}
