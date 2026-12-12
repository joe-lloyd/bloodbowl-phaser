import { z } from "zod";

const quiet = () => undefined;

export function quietEngine(): void {
  const { SIM_VERBOSE: verbose } = z
    .object({ SIM_VERBOSE: z.string().optional() })
    .parse(process.env);
  let errors = 0;
  console.log = quiet;
  console.info = quiet;
  console.debug = quiet;
  console.warn = quiet;
  const stderrError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    errors++;
    if (verbose) stderrError(...args);
  };
  process.on("exit", () => {
    if (errors > 0) {
      process.stderr.write(
        `The engine logged ${String(errors)} console errors (set SIM_VERBOSE=1 to see them).\n`
      );
    }
  });
}
