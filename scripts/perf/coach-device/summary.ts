import type { DecisionRow } from "./protocol";

export interface PhoneReading {
  batteryC: number | null;
  thermalStatus: number | null;
}

export interface CellRun {
  name: string;
  samples: number;
  rows: DecisionRow[];
  before: PhoneReading;
  after: PhoneReading;
  workersStarted: number;
  games: number;
  minutes: number;
}

interface CellSummary {
  name: string;
  samples: number;
  declarations: number;
  cutPercent: number;
  cutMargin: number;
  firstRoundPerOption: number;
  p50: number;
  p90: number;
  max: number;
  firstQuarterP50: number;
  lastQuarterP50: number;
}

function percentile(values: readonly number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return NaN;
  const at = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[at] ?? NaN;
}

const quarterP50 = (rows: readonly DecisionRow[], quarter: 0 | 3) => {
  const size = Math.max(1, Math.floor(rows.length / 4));
  const slice = quarter === 0 ? rows.slice(0, size) : rows.slice(-size);
  return percentile(slice.map((row) => row.ms), 0.5);
};

function summarizeCell(name: string, samples: number, rows: readonly DecisionRow[]): CellSummary {
  const declarations = rows.filter((row) => row.kind === "declaration").sort((a, b) => a.endedAt - b.endedAt);
  const n = declarations.length;
  const cut = n === 0 ? 0 : declarations.filter((row) => row.cut).length / n;
  const perOption = declarations.map((row) =>
    row.firstRoundOptions === 0 ? 0 : row.firstRoundScored / row.firstRoundOptions
  );
  const ms = declarations.map((row) => row.ms);
  return {
    name,
    samples,
    declarations: n,
    cutPercent: 100 * cut,
    cutMargin: n === 0 ? NaN : 196 * Math.sqrt((cut * (1 - cut)) / n),
    firstRoundPerOption: perOption.reduce((sum, value) => sum + value, 0) / Math.max(1, n),
    p50: percentile(ms, 0.5),
    p90: percentile(ms, 0.9),
    max: Math.max(...ms),
    firstQuarterP50: quarterP50(declarations, 0),
    lastQuarterP50: quarterP50(declarations, 3),
  };
}

const seconds = (ms: number) => (ms / 1000).toFixed(2);
const celsius = (reading: PhoneReading) => (reading.batteryC === null ? "?" : reading.batteryC.toFixed(1));

function cellLine(run: CellRun): string {
  const s = summarizeCell(run.name, run.samples, run.rows);
  return [
    s.name,
    String(s.declarations),
    `${s.cutPercent.toFixed(1)} ± ${s.cutMargin.toFixed(1)}`,
    `${s.firstRoundPerOption.toFixed(2)} of ${String(s.samples)}`,
    seconds(s.p50),
    seconds(s.p90),
    seconds(s.max),
    `${seconds(s.firstQuarterP50)} → ${seconds(s.lastQuarterP50)}`,
    `${celsius(run.before)} → ${celsius(run.after)}`,
    `${String(run.before.thermalStatus ?? "?")} → ${String(run.after.thermalStatus ?? "?")}`,
    String(run.games),
    run.minutes.toFixed(0),
  ].join(" | ");
}

export function summaryTable(runs: readonly CellRun[]): string {
  const header = [
    "Cell",
    "Declarations",
    "Cut %",
    "First-round samples per option",
    "p50 s",
    "p90 s",
    "max s",
    "p50 first → last quarter",
    "Battery °C",
    "Thermal status",
    "Games",
    "Minutes",
  ];
  return [
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
    ...runs.map((run) => `| ${cellLine(run)} |`),
    ...rustTable(runs),
  ].join("\n");
}

function rustTable(runs: readonly CellRun[]): string[] {
  const lines: string[] = [];
  for (const { name, rows } of runs) {
    const paired = rows.flatMap(({ ms, rust }) => rust ? { ms, ...rust } : []);
    if (paired.length === 0) continue;
    const timings = (key: "ms" | "hardMs" | "standardMs") =>
      [0.5, 0.9].map((q) => percentile(paired.map((row) => row[key]), q).toFixed(2)).join(" / ");
    const fields = [name, paired.length, timings("ms"), timings("hardMs"), timings("standardMs")];
    lines.push(`| ${fields.join(" | ")} |`);
  }
  if (lines.length === 0) return [];
  return [
    "",
    "Same declarations, median / p90 in milliseconds. Rust timings exclude loading the board. Cut rates above apply to TypeScript.",
    "",
    "| Cell | Positions | TypeScript Hard | Rust Hard | Rust Standard |",
    "| --- | ---: | ---: | ---: | ---: |",
    ...lines,
  ];
}

export function byGameType(run: CellRun): string {
  const types = [...new Set(run.rows.map((row) => row.gameType))];
  return types
    .map((type) => {
      const s = summarizeCell(type, run.samples, run.rows.filter((row) => row.gameType === type));
      return `- ${run.name} ${type}: ${String(s.declarations)} declarations, ${s.cutPercent.toFixed(1)}% cut, ${s.firstRoundPerOption.toFixed(2)} of ${String(s.samples)}, p90 ${seconds(s.p90)} s`;
    })
    .join("\n");
}
