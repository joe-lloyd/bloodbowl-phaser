import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { processPool } from "../../scripts/coach/policy-study/pool";

const entry = fileURLToPath(
  new URL("../fixtures/policy-pool/heap-worker.mjs", import.meta.url)
);
const MB = 1024 * 1024;

async function workerHeapMb(execArgv: string[]): Promise<number> {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "pool-")), "heap");
  await processPool({ entry, args: [], execArgv }, [file], 1);
  return Number(readFileSync(file, "utf8")) / MB;
}

describe("the lab worker pool", () => {
  it("caps each worker's heap near 512 MB", async () => {
    const heap = await workerHeapMb([]);
    expect(heap).toBeGreaterThanOrEqual(512);
    expect(heap).toBeLessThan(720);
  });

  it("keeps a heap size the caller chose", async () => {
    const heap = await workerHeapMb(["--max-old-space-size=256"]);
    expect(heap).toBeGreaterThanOrEqual(256);
    expect(heap).toBeLessThan(464);
  });
});
