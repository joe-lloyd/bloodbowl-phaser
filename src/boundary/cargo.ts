import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";

const environment = z.object({ PATH: z.string().default("") });

export function cargoEnvironment() {
  const { PATH } = environment.parse(process.env);
  return {
    ...process.env,
    PATH: [path.join(homedir(), ".cargo", "bin"), PATH].join(path.delimiter),
  };
}
