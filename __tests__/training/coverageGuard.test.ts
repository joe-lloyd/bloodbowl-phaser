import { describe, expect, it } from "vitest";
import type { PolicyUse, VarietyFile } from "../../scripts/coach/training-loop/varietyFile";
import { createCoachRng } from "../../src/simulation/rng";
import type { VarietyCheck } from "../../training/boundary/schemas";
import { guardRows, narrower } from "../../training/server/coverageGuard";

const ROSTERS = Array.from({ length: 16 }, (_, i) => `Roster ${String(i).padStart(2, "0")}`);
const ACTIONS = Array.from({ length: 14 }, (_, i) => `action ${String(i)}`);
const DROPPED = new Set(ACTIONS.slice(0, 6));
const MATCHES = 4;

function varietyFile(losing: string | null): VarietyFile {
  const rng = createCoachRng(11);
  const used = (name: string, matches: number) =>
    Array.from({ length: matches }, () => rng.next() < 0.02 * (1 + ACTIONS.indexOf(name))).filter(Boolean).length;
  const use = (drops: boolean): PolicyUse => {
    const counts = Object.fromEntries(ACTIONS.map((name) => [name, used(name, MATCHES)]));
    const kept = Object.entries(counts).filter(([name]) => !drops || !DROPPED.has(name));
    return { matches: MATCHES, actions: Object.fromEntries(kept), skills: counts };
  };
  const blocksOf = (roster: string, r: number) =>
    Array.from({ length: 40 }, (_, b) => ({
      block: `pair-${String(r)}-${String(b)}`,
      candidate: use(roster === losing),
      frozen: use(false),
    }));
  const rosters = new Map(ROSTERS.map((roster, r) => [roster, blocksOf(roster, r)]));
  return { format: "bb7-variety", rosters: Object.fromEntries(rosters) };
}

const strays = ({ interval }: VarietyCheck) => interval !== null && interval.high < 0;

describe("the coverage guard", () => {
  it("keeps a step when teams differ only by chance, though some intervals sit wholly below zero", () => {
    const rows = guardRows(varietyFile(null));
    expect(rows.flatMap((row) => [row.actions, row.skills]).some((check) => strays(check))).toBe(true);
    expect(rows.filter((row) => narrower(row) !== null)).toEqual([]);
  });

  it("catches the one team that stopped using six actions", () => {
    const flagged = guardRows(varietyFile("Roster 05")).filter((row) => narrower(row) !== null);
    expect(flagged.map((row) => [row.roster, narrower(row)])).toEqual([["Roster 05", "actions"]]);
  });
});
