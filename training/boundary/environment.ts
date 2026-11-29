import path from "node:path";
import process from "node:process";
import { z } from "zod";

const environmentSchema = z.object({
  HOME: z.string().min(1),
  PATH: z.string().default("/usr/bin:/bin"),
  TRAINING_GROUND_DATA: z.string().min(1, "Set TRAINING_GROUND_DATA"),
  TRAINING_GROUND_PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65_535)
    .default(3960),
  TRAINING_GROUND_HOST: z.string().min(1).default("127.0.0.1"),
  TRAINING_GROUND_NAMES: z
    .string()
    .default("localhost,127.0.0.1,training.home.arpa")
    .transform((names) => new Set(names.split(",").map((name) => name.trim()))),
  TRAINING_GROUND_FLEET: z.string().min(1).optional(),
  TRAINING_GROUND_FLEET_SKIP: z.string().default("hasaki jellybingus"),
});

export function trainingEnvironment() {
  const env = environmentSchema.parse(process.env);
  return {
    ...env,
    fleet:
      env.TRAINING_GROUND_FLEET ??
      path.join(env.HOME, ".t3/deathbowl-plan/fleet/fleet.sh"),
    jobEnvironment: {
      ...process.env,
      PATH: `${env.HOME}/.local/bin:/usr/local/bin:${env.PATH}`,
      FLEET_SKIP: env.TRAINING_GROUND_FLEET_SKIP,
    },
  };
}
