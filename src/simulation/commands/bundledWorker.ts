import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { simulatorWorkerArgs } from "../../boundary/nativeSimulator";
import { NODE_BUILD, forkWorkers, type AttachWorker } from "./workers";

export async function batchProcesses(
  count: number,
  attach: AttachWorker
): Promise<void> {
  const { build } = await import("esbuild");
  const directory = mkdtempSync(path.join(tmpdir(), "sim-workers-"));
  const entry = path.join(directory, "worker.mjs");
  try {
    await build({
      ...NODE_BUILD,
      entryPoints: [fileURLToPath(new URL("batchWorker.ts", import.meta.url))],
      outfile: entry,
    });
    copyFileSync(
      new URL("../viewer.html", import.meta.url),
      path.join(directory, "viewer.html")
    );
    await forkWorkers(
      { entry, args: simulatorWorkerArgs(), execArgv: ["--single-threaded-gc"], count },
      attach
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
