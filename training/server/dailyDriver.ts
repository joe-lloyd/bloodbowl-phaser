import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { errorText } from "../../src/ui/errorText";
import type { RunStore } from "./runs";

const run = promisify(execFile);
const LIST = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "daily-driver"];

export const labsElsewhere =
  (runs: RunStore) =>
  async (own: string): Promise<string | null> => {
    if (runs.list().some((r) => r.state === "running"))
      return "A run on the Runs screen is using Daily Driver.";
    try {
      const { stdout } = await run("ssh", [...LIST, "ps axo command"], {
        timeout: 30_000,
      });
      const other = stdout
        .split("\n")
        .some(
          (line) => line.includes("policy-study/run.ts") && !line.includes(own)
        );
      return other ? "Another lab job is using Daily Driver." : null;
    } catch (error: unknown) {
      return `Daily Driver did not answer: ${errorText(error)}`;
    }
  };
