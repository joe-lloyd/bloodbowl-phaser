import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { capabilities, type Capability } from "./capability";
import { PASS_REASONS, readMeasures, readProbeFile } from "./observations";
import { type Tallies, type Tally, tallyAll, total } from "./tally";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { summary: { type: "string" }, measures: { type: "string" } },
});

const pct = (part: number, whole: number) => (whole > 0 ? `${((100 * part) / whole).toFixed(0)}%` : "-");
const per100 = (count: number, matches: number) => (matches > 0 ? ((100 * count) / matches).toFixed(0) : "-");
const mean = (sum: number, n: number) => (n > 0 ? (sum / n).toFixed(3) : "-");
const ratio = (part: number, whole: number) => `${String(part)}/${String(whole)}`;

const line = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;

function table(head: readonly string[], rows: readonly string[][]): string {
  return [line(head), line(head.map(() => "---")), ...rows.map((row) => line(row))].join("\n");
}

const PASS_HEAD = [
  "Roster",
  "Matches",
  "Thrower",
  "Catcher",
  "Short pass",
  "Real turns/100",
  "Games with a chance",
  "Standard passes/100",
  "Games Standard passed",
  "Completions/100",
  "Hand-offs/100",
  "Pass in shortlist",
  "Hard passes",
  "Oracle turns better",
  "Oracle games",
  "Oracle mean gain",
] as const;

function passRow(roster: string, { counts: c }: Tally, cap: Capability | undefined): string[] {
  return [
    roster,
    String(c.matches),
    cap?.thrower ?? "-",
    cap?.catcher ?? "-",
    cap ? `${(100 * cap.shortPass).toFixed(0)}%` : "-",
    per100(c.realTurns, c.matches),
    pct(c.realMatches, c.matches),
    per100(c.declared, c.matches),
    pct(c.declaredMatches, c.matches),
    per100(c.completions, c.matches),
    per100(c.handoffs, c.matches),
    pct(c.shortlist, c.real),
    ratio(c.hardPasses, c.hardRuns),
    ratio(c.oracleTurnsBetter, c.oracleTurns),
    ratio(c.oracleMatches, c.compared),
    mean(c.oracleDiff, c.oracleRuns),
  ];
}

const REASON_HEAD = ["Reason", "Share of chances", "Turns the oracle passes, per 100 games", "Gain, TD per 100 games"] as const;

function reasonRows(t: Tally): string[][] {
  const { counts, reasons, reasonTurns, reasonGain } = t;
  return PASS_REASONS.map((reason) => [
    reason,
    pct(reasons[reason] ?? 0, counts.real),
    per100(reasonTurns[reason] ?? 0, counts.matches),
    ((100 * (reasonGain[reason] ?? 0)) / Math.max(1, counts.matches)).toFixed(1),
  ]);
}

const RUSH_HEAD = [
  "Roster",
  "Matches",
  "Rush-only threats/100",
  "Took",
  "Oracle runs",
  "Rush better",
  "Rush worse",
  "Mean gain",
] as const;

function rushRow(roster: string, { counts: c }: Tally): string[] {
  return [
    roster,
    String(c.matches),
    per100(c.rushChances, c.matches),
    pct(c.rushTook, c.rushChances),
    String(c.rushOracle),
    pct(c.rushBetter, c.rushOracle),
    pct(c.rushWorse, c.rushOracle),
    mean(c.rushDiff, c.rushOracle),
  ];
}

const HALF_HEAD = [
  "Roster",
  "Last turns with the ball",
  "Scored",
  "Carrier could reach",
  "Only a transfer could score",
  "Transfer tried",
  "Transfer-only scored",
  "No way to score",
  "Ended 1 short",
  "Ended 2 short",
] as const;

function halfRow(roster: string, { counts: c }: Tally): string[] {
  return [
    roster,
    String(c.halves),
    pct(c.halvesScored, c.halves),
    pct(c.runOpen, c.halves),
    String(c.transferOnly),
    pct(c.transferTried, c.transferOnly),
    pct(c.transferScored, c.transferOnly),
    pct(c.noWay, c.halves),
    pct(c.shortOne, c.halves),
    pct(c.shortTwo, c.halves),
  ];
}

const caps = capabilities();

function section(gameType: string, byRoster: ReadonlyMap<string, Tally>): string[] {
  const rosters = [...byRoster].sort(([a], [b]) => a.localeCompare(b));
  const all = total(byRoster);
  const rows = (row: (roster: string, t: Tally) => string[]) => [
    ...rosters.map(([roster, t]) => row(roster, t)),
    row("All", all),
  ];
  return [
    `## ${gameType}: passing`,
    table(PASS_HEAD, rows((roster, t) => passRow(roster, t, caps.get(roster)))),
    `## ${gameType}: why the planner did not pass`,
    table(REASON_HEAD, reasonRows(all)),
    `## ${gameType}: rushing`,
    table(RUSH_HEAD, rows(rushRow)),
    `## ${gameType}: last turn of each half`,
    table(HALF_HEAD, rows(halfRow)),
  ];
}

const sections = (tallies: Tallies) => [...tallies].flatMap(([gameType, byRoster]) => section(gameType, byRoster));

const held = values.measures ? readMeasures(values.measures) : null;
const tallies = tallyAll(
  positionals.flatMap((file) => readProbeFile(file)),
  held
);
console.log(sections(tallies).join("\n\n"));
const summary = [...tallies].map(([type, byRoster]) => [type, Object.fromEntries(byRoster)] as const);
if (values.summary) writeFileSync(values.summary, JSON.stringify(Object.fromEntries(summary), null, 1));
