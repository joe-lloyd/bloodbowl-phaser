import { describe, expect, it } from "vitest";
import type { DecisionRow } from "../../scripts/perf/coach-device/protocol";
import { summarizeCell } from "../../scripts/perf/coach-device/summary";
import { RosterName } from "../../src/types/Team";

const row = (ms: number, cut: boolean, scored: number): DecisionRow => ({
  cell: "normal-8",
  game: 0,
  seed: 1,
  gameType: "sevens",
  rosters: [RosterName.HUMAN, RosterName.ORC],
  kind: "declaration",
  ms,
  cut,
  rounds: 2,
  firstRoundSeeds: 8,
  firstRoundOptions: 4,
  firstRoundScored: scored,
  skipped: 0,
  lateReplies: 0,
  endedAt: ms,
});

describe("coach device summary", () => {
  it("scores declarations only, in the order they ended", () => {
    const rows: DecisionRow[] = [
      row(400, false, 32),
      row(1600, true, 20),
      row(900, false, 32),
      row(1500, true, 28),
      { ...row(5000, true, 0), kind: "answer" },
    ];

    const summary = summarizeCell("normal-8", 8, rows);

    expect(summary.declarations).toBe(4);
    expect(summary.cutPercent).toBe(50);
    expect(summary.cutMargin).toBeCloseTo(49, 0);
    expect(summary.firstRoundPerOption).toBe(7);
    expect(summary.p50).toBe(900);
    expect(summary.p90).toBe(1600);
    expect(summary.max).toBe(1600);
    expect(summary.firstQuarterP50).toBe(400);
    expect(summary.lastQuarterP50).toBe(1600);
  });
});
