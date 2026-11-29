import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  type Gain,
  PASS_REASONS,
  type PassChance,
  type ProbedMatch,
  type ProbedTeam,
  readProbeFile,
  type TeamLog,
} from "./observations";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { summary: { type: "string" } },
});

const CLEAR = 2;
const GAME_CLEAR = 3;

const better = (gain: Gain | null, sigmas = CLEAR) => gain !== null && gain.diff > 0 && gain.diff > sigmas * gain.se;

interface Tally {
  matches: number;
  offered: number;
  real: number;
  realMatches: number;
  declared: number;
  declaredMatches: number;
  throws: number;
  completions: number;
  completedMatches: number;
  handoffs: number;
  receiverMoves: number;
  reasons: Record<string, number>;
  shortlist: number;
  hardRuns: number;
  hardPasses: number;
  oracleRuns: number;
  oracleBetter: number;
  oracleMatches: number;
  oracleGain: number;
  rushChances: number;
  rushTook: number;
  rushOracle: number;
  rushBetter: number;
  rushGain: number;
  oracleRan: number;
  halves: number;
  halvesScored: number;
  runOpen: number;
  transferOnly: number;
  transferTried: number;
  transferScored: number;
  noWay: number;
  shortOne: number;
  shortTwo: number;
}

const emptyTally = (): Tally => ({
  matches: 0,
  offered: 0,
  real: 0,
  realMatches: 0,
  declared: 0,
  declaredMatches: 0,
  throws: 0,
  completions: 0,
  completedMatches: 0,
  handoffs: 0,
  receiverMoves: 0,
  reasons: Object.fromEntries(PASS_REASONS.map((reason) => [reason, 0])),
  shortlist: 0,
  hardRuns: 0,
  hardPasses: 0,
  oracleRuns: 0,
  oracleBetter: 0,
  oracleMatches: 0,
  oracleGain: 0,
  rushChances: 0,
  rushTook: 0,
  rushOracle: 0,
  rushBetter: 0,
  rushGain: 0,
  oracleRan: 0,
  halves: 0,
  halvesScored: 0,
  runOpen: 0,
  transferOnly: 0,
  transferTried: 0,
  transferScored: 0,
  noWay: 0,
  shortOne: 0,
  shortTwo: 0,
});

function addPasses(t: Tally, chances: readonly PassChance[]): void {
  t.real += chances.length;
  t.realMatches += Number(chances.length > 0);
  for (const chance of chances) {
    t.reasons[chance.reason] = (t.reasons[chance.reason] ?? 0) + 1;
    t.shortlist += Number(chance.shortlistPass);
    t.hardRuns += Number(chance.hard !== null);
    t.hardPasses += Number(chance.hard === "pass");
    t.oracleRuns += Number(chance.oracle !== null);
    t.oracleBetter += Number(better(chance.oracle));
    t.oracleGain += Math.max(0, chance.oracle?.diff ?? 0);
    t.oracleRan += chance.oracle?.ran ?? 0;
  }
  t.oracleMatches += Number(chances.some((chance) => better(chance.oracle, GAME_CLEAR)));
}

function addRushes(t: Tally, log: TeamLog): void {
  for (const rush of log.rushChances) {
    t.rushChances++;
    t.rushTook += Number(rush.took === true);
    t.rushOracle += Number(rush.oracle !== null);
    t.rushBetter += Number(better(rush.oracle));
    t.rushGain += Math.max(0, rush.oracle?.diff ?? 0);
  }
}

function addHalves(t: Tally, log: TeamLog): void {
  for (const half of log.halfEnds) {
    const transfer = half.handoff || half.pass || half.deep;
    t.halves++;
    t.halvesScored += Number(half.scored);
    t.runOpen += Number(half.run);
    t.noWay += Number(!half.run && !transfer);
    if (!half.run && transfer) {
      t.transferOnly++;
      t.transferTried += Number(half.transferTried);
      t.transferScored += Number(half.scored);
    }
    t.shortOne += Number(half.shortBy === 1);
    t.shortTwo += Number(half.shortBy === 2);
  }
}

function addTeam(t: Tally, { log, telemetry }: ProbedTeam): void {
  const { tallies } = telemetry;
  t.matches++;
  t.offered += log.offered;
  t.declared += log.standardPasses;
  t.declaredMatches += Number(log.standardPasses > 0);
  t.throws += tallies.passes;
  t.completions += tallies.completions;
  t.completedMatches += Number(tallies.completions > 0);
  t.handoffs += tallies.handoffs;
  t.receiverMoves += log.receiverMoves;
  addPasses(t, log.passChances);
  addRushes(t, log);
  addHalves(t, log);
}

type Tallies = Map<string, Map<string, Tally>>;

function tallyAll(matches: readonly ProbedMatch[]): Tallies {
  const out: Tallies = new Map();
  for (const match of matches) {
    const byRoster = out.get(match.gameType) ?? new Map<string, Tally>();
    out.set(match.gameType, byRoster);
    for (const team of match.teams) {
      const t = byRoster.get(team.log.roster) ?? emptyTally();
      byRoster.set(team.log.roster, t);
      addTeam(t, team);
    }
  }
  return out;
}

const pct = (part: number, whole: number) => (whole > 0 ? `${((100 * part) / whole).toFixed(0)}%` : "-");
const per100 = (count: number, matches: number) => (matches > 0 ? ((100 * count) / matches).toFixed(0) : "-");

const PASS_HEAD = [
  "Roster",
  "Matches",
  "Offers/100",
  "Real/100",
  "Games with a real chance",
  "Declared/100",
  "Games with a declared pass",
  "Throws/100",
  "Completions/100",
  "Games with a completion",
  "Hand-offs/100",
  "Pass in shortlist",
  "Hard passes",
  "Oracle: pass better",
  "Oracle: thrown",
  "Oracle: games",
  "Main reason",
] as const;

function mainReason(t: Tally): string {
  let reason = "-";
  let count = 0;
  for (const [name, n] of Object.entries(t.reasons))
    if (name !== "passed" && n > count) [reason, count] = [name, n];
  return count > 0 ? `${reason} ${pct(count, t.real)}` : "-";
}

function passRow(roster: string, t: Tally): string[] {
  return [
    roster,
    String(t.matches),
    per100(t.offered, t.matches),
    per100(t.real, t.matches),
    pct(t.realMatches, t.matches),
    per100(t.declared, t.matches),
    pct(t.declaredMatches, t.matches),
    per100(t.throws, t.matches),
    per100(t.completions, t.matches),
    pct(t.completedMatches, t.matches),
    per100(t.handoffs, t.matches),
    pct(t.shortlist, t.real),
    `${String(t.hardPasses)}/${String(t.hardRuns)}`,
    `${String(t.oracleBetter)}/${String(t.oracleRuns)}`,
    pct(t.oracleRan, t.oracleRuns),
    pct(t.oracleMatches, t.matches),
    mainReason(t),
  ];
}

const RUSH_HEAD = ["Roster", "Matches", "Rush-only threats/100", "Took", "Oracle runs", "Rush better", "Mean gain"] as const;

function rushRow(roster: string, t: Tally): string[] {
  return [
    roster,
    String(t.matches),
    per100(t.rushChances, t.matches),
    pct(t.rushTook, t.rushChances),
    String(t.rushOracle),
    pct(t.rushBetter, t.rushOracle),
    t.rushOracle > 0 ? (t.rushGain / t.rushOracle).toFixed(3) : "-",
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

function halfRow(roster: string, t: Tally): string[] {
  return [
    roster,
    String(t.halves),
    pct(t.halvesScored, t.halves),
    pct(t.runOpen, t.halves),
    String(t.transferOnly),
    pct(t.transferTried, t.transferOnly),
    pct(t.transferScored, t.transferOnly),
    pct(t.noWay, t.halves),
    pct(t.shortOne, t.halves),
    pct(t.shortTwo, t.halves),
  ];
}

const line = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;

function table(head: readonly string[], rows: readonly string[][]): string {
  return [line(head), line(head.map(() => "---")), ...rows.map((row) => line(row))].join("\n");
}

type Count = Exclude<keyof Tally, "reasons">;

const COUNTS = Object.keys(emptyTally()).filter((key): key is Count => key !== "reasons");

function total(byRoster: ReadonlyMap<string, Tally>): Tally {
  const sum = emptyTally();
  for (const t of byRoster.values()) {
    for (const key of COUNTS) sum[key] += t[key];
    for (const [reason, n] of Object.entries(t.reasons)) sum.reasons[reason] = (sum.reasons[reason] ?? 0) + n;
  }
  return sum;
}

function sections(tallies: Tallies): string[] {
  const out: string[] = [];
  for (const [gameType, byRoster] of tallies) {
    const rosters = [...byRoster.entries()].sort(([a], [b]) => a.localeCompare(b));
    const all = total(byRoster);
    out.push(
      `## ${gameType}: passing`,
      table(PASS_HEAD, [...rosters.map(([roster, t]) => passRow(roster, t)), passRow("All", all)]),
      `## ${gameType}: rushing`,
      table(RUSH_HEAD, [...rosters.map(([roster, t]) => rushRow(roster, t)), rushRow("All", all)]),
      `## ${gameType}: last turn of each half`,
      table(HALF_HEAD, [...rosters.map(([roster, t]) => halfRow(roster, t)), halfRow("All", all)])
    );
  }
  return out;
}

const matches = positionals.flatMap((file) => readProbeFile(file));
const tallies = tallyAll(matches);
console.log(sections(tallies).join("\n\n"));
const summary = [...tallies].map(([type, byRoster]) => [type, Object.fromEntries(byRoster)] as const);
if (values.summary) writeFileSync(values.summary, JSON.stringify(Object.fromEntries(summary), null, 1));
