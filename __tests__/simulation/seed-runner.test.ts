import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runSeeds } from "../../scripts/coach/seed-runner";

const SETTINGS = { gameType: "sevens", samples: 8, hard: true };

function stoppedRun(stored: string | null) {
  const out = path.join(mkdtempSync(path.join(tmpdir(), "seed-runner-")), "probe.json");
  mkdirSync(`${out}.parts`);
  writeFileSync(`${out}.parts/7.json`, "kept part");
  if (stored !== null) writeFileSync(`${out}.parts/settings.json`, stored);
  return {
    out,
    rerun: (settings: typeof SETTINGS) =>
      runSeeds({
        entry: "unused",
        args: [],
        label: "test",
        out,
        first: 7,
        games: 1,
        workers: 1,
        worker: false,
        settings,
        play: () => Promise.reject(new Error("every part is kept")),
        merge: (files) => files.map((file) => readFileSync(file, "utf8")).join(","),
      }),
  };
}

describe("seed runner reruns", () => {
  it("resumes from parts made with the same settings", async () => {
    const run = stoppedRun(JSON.stringify(SETTINGS));
    await run.rerun(SETTINGS);
    expect(readFileSync(run.out, "utf8")).toBe("kept part");
    expect(existsSync(`${run.out}.parts`)).toBe(false);
  });

  it("refuses parts made with other settings and keeps them", async () => {
    const run = stoppedRun(JSON.stringify({ ...SETTINGS, samples: 4 }));
    await expect(run.rerun(SETTINGS)).rejects.toThrow(
      `${run.out}.parts holds parts made with {"gameType":"sevens","samples":4,"hard":true}, not {"gameType":"sevens","samples":8,"hard":true}. Delete it or choose another --out.`
    );
    expect(readFileSync(`${run.out}.parts/7.json`, "utf8")).toBe("kept part");
    expect(existsSync(run.out)).toBe(false);
  });

  it("refuses parts whose settings were never recorded", async () => {
    const run = stoppedRun(null);
    await expect(run.rerun(SETTINGS)).rejects.toThrow("holds parts made with unrecorded settings");
  });
});
