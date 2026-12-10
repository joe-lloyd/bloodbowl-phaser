import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mergeCoverage, readCoverage } from "../../scripts/coach/action-coverage/model";
import { emptyUsage } from "../../src/simulation/telemetry";

const rosters = { Human: { matches: 1, completed: 1, usage: emptyUsage(), held: { Block: 1 } } };

function coverageFile(sevens: Record<string, unknown>) {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "coverage-")), "merged.json");
  writeFileSync(file, JSON.stringify({ format: "bb7-coverage", gameTypes: { sevens } }));
  return readCoverage(file);
}

describe("coverage files", () => {
  it("reads a file from before the coach was recorded as the planner on starting rosters", () => {
    const old = coverageFile({ seeds: [1], rosters });
    expect(old.gameTypes["sevens"]?.play).toEqual({ coach: { level: "planner" }, teams: "starting" });
  });

  it("refuses to merge one game type played two ways", () => {
    const planner = coverageFile({ seeds: [1], rosters });
    const hard = coverageFile({ play: { coach: { level: "hard", samples: 4 }, teams: "developed" }, seeds: [2], rosters });
    expect(() => mergeCoverage([planner, hard])).toThrow("cannot merge");
  });
});
