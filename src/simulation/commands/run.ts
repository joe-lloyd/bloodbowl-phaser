import * as fs from "node:fs";
import path from "node:path";
import { availableParallelism } from "node:os";
import { batchProcesses } from "./bundledWorker";
import type { JevStats } from "../coaches/jev";
import type { FindingKind } from "../runMatch";
import { createCoachRng } from "../rng";
import { renderIndexHtml } from "../viewer";
import {
  type BatchFinding,
  type MatchResult,
  type MatchSummary,
  type PlannedMatch,
  type RunOptions,
  runner,
} from "./matchRunner";

export const BLOCKING: ReadonlySet<FindingKind> = new Set([
  "invariant",
  "engine-error",
  "no-candidates",
  "budget-exhausted",
]);

export function planMatches(
  options: Pick<RunOptions, "seed" | "games" | "rosters">
): PlannedMatch[] {
  const pairing = createCoachRng(options.seed);
  return Array.from({ length: options.games }, (_, i) => ({
    seed: options.seed + i,
    rosters: [pairing.pick(options.rosters), pairing.pick(options.rosters)],
  }));
}

type Collect = (result: MatchResult) => void;

async function parallelMatches(
  options: RunOptions,
  plan: PlannedMatch[],
  collect: Collect
): Promise<void> {
  let next = 0;
  const count = Math.min(options.concurrency, plan.length, availableParallelism());
  await batchProcesses(count, (child, finish, fail) => {
    let finished = false;
    child.on("message", (result: MatchResult | "ready") => {
      if (result !== "ready") collect(result);
      const job = plan[next++];
      if (job) child.send(job);
      else {
        finished = true;
        child.disconnect();
      }
    });
    child.on("exit", (code) => {
      if (!finished || code !== 0) fail(new Error("Simulation worker exited early"));
      else finish();
    });
    child.send(options);
  });
}

async function playMatches(
  options: RunOptions,
  stats: JevStats[],
  collect: Collect
): Promise<void> {
  const plan = planMatches(options);
  const local = options.home !== "jev" && options.away !== "jev";
  if (local && options.concurrency > 1 && plan.length > 1)
    return parallelMatches(options, plan, collect);

  const play = runner(options, stats);
  let next = 0;
  const worker = async () => {
    for (let job = plan[next++]; job; job = plan[next++]) collect(await play(job));
  };
  const length = Math.min(options.concurrency, plan.length);
  await Promise.all(Array.from({ length }, worker));
}

function collectMatches(games: number) {
  const matches: MatchSummary[] = [];
  const findings: BatchFinding[] = [];
  const commandCounts: Record<string, number> = {};
  let done = 0;
  const started = Date.now();
  const collect = (result: MatchResult) => {
    if (result.match) matches.push(result.match);
    findings.push(...result.findings);
    for (const [command, count] of Object.entries(result.counts))
      commandCounts[command] = (commandCounts[command] ?? 0) + count;
    done++;
    process.stderr.write(
      `\r${String(done)}/${String(games)} matches, ${String(findings.length)} findings, ${((Date.now() - started) / 1000).toFixed(0)}s`
    );
  };
  return { matches, findings, commandCounts, collect };
}

function groupFindings(findings: BatchFinding[]) {
  const groups = new Map<
    string,
    {
      kind: FindingKind;
      count: number;
      matches: Set<number>;
      example: (typeof findings)[number];
    }
  >();
  for (const finding of findings) {
    const group = groups.get(finding.key) ?? {
      kind: finding.kind,
      count: 0,
      matches: new Set(),
      example: finding,
    };
    group.count++;
    group.matches.add(finding.seed);
    groups.set(finding.key, group);
  }
  return [...groups]
    .map(([key, g]) => ({
      key,
      kind: g.kind,
      blocking: BLOCKING.has(g.kind),
      count: g.count,
      matches: g.matches.size,
      example: {
        file: g.example.file,
        step: g.example.step,
        phase: g.example.phase,
        turn: g.example.turn,
        message: g.example.message,
      },
    }))
    .sort(
      (a, b) => Number(b.blocking) - Number(a.blocking) || b.matches - a.matches
    );
}

export async function runBatch(options: RunOptions): Promise<number> {
  fs.mkdirSync(options.out, { recursive: true });
  const jevStats: JevStats[] = [];
  const { matches, findings, commandCounts, collect } = collectMatches(options.games);
  await playMatches(options, jevStats, collect);
  process.stderr.write("\n");
  matches.sort((a, b) => a.seed - b.seed);
  findings.sort((a, b) => a.seed - b.seed);
  const grouped = groupFindings(findings);
  const completed = matches.filter((m) => m.phase === "GAME_OVER").length;
  const touchdowns = matches.reduce(
    (sum, m) => sum + m.score[0] + m.score[1],
    0
  );
  const summary = {
    options: { ...options, rosters: options.rosters.length },
    matches: matches.length,
    completed,
    touchdowns,
    averageCommands: Math.round(
      matches.reduce((s, m) => s + m.commands, 0) / Math.max(1, matches.length)
    ),
    averageMs: Math.round(
      matches.reduce((s, m) => s + m.ms, 0) / Math.max(1, matches.length)
    ),
    commandCoverage: commandCounts,
    ...((jevStats.length > 0) && { jev: jevStats }),
    findings: grouped,
    perMatch: matches,
  };
  if (options.html) {
    fs.writeFileSync(
      path.join(options.out, "index.html"),
      renderIndexHtml({
        title: `Simulation: ${options.home} vs ${options.away}, ${String(options.games)} matches from seed ${String(options.seed)}`,
        coaches: [options.home, options.away],
        matches: matches.flatMap((m) =>
          m.file
            ? {
                  ...m,
                  page: path.basename(m.file).replace(/\.json$/, ".html"),
                }
            : []
        ),
        commandCoverage: commandCounts,
        findings: grouped,
      })
    );
  }
  fs.writeFileSync(
    path.join(options.out, "summary.json"),
    JSON.stringify(summary, null, 2)
  );
  printSummary(summary, grouped, options);

  const blocking = grouped.some(
    (g) => g.blocking || (options.strict && g.kind === "rejected-candidate")
  );
  return blocking ? 1 : 0;
}

function printSummary(
  summary: {
    matches: number;
    completed: number;
    touchdowns: number;
    averageCommands: number;
    averageMs: number;
    commandCoverage: Record<string, number>;
    jev?: JevStats[];
  },
  grouped: {
    key: string;
    blocking: boolean;
    count: number;
    matches: number;
    example: { file: string | null; step: number; message: string };
  }[],
  options: RunOptions
): void {
  const lines = [
    `${String(summary.completed)}/${String(summary.matches)} matches reached full time, ${String(summary.touchdowns)} touchdowns, ` +
      `${String(summary.averageCommands)} commands and ${String(summary.averageMs)} ms per match on average.`,
    `Commands exercised: ${Object.entries(summary.commandCoverage)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${String(v)}`)
      .join(", ")}`,
  ];
  const jevStats = summary.jev ?? [];
  for (const stats of jevStats) {
    lines.push(
      `Jev: ${String(stats.calls)} calls, ${String(stats.failures)} failed, ${String(stats.calls ? Math.round(stats.totalMs / stats.calls) : 0)} ms average, ` +
        `${String(stats.inputTokens)} input and ${String(stats.outputTokens)} output tokens.`
    );
  }
  lines.push(
    "",
    grouped.length > 0 ? "Findings (blocking first):" : "No findings."
  );
  for (const g of grouped) {
    lines.push(
      `  ${g.blocking ? "FAIL" : "warn"} ${g.key}: ${String(g.count)}x in ${String(g.matches)} matches`,
      `       ${g.example.message}`
    );
    if (g.example.file)
      lines.push(
        `       pnpm sim:replay ${g.example.file} --step ${String(g.example.step)}`
      );
  }
  lines.push("", `Summary: ${path.join(options.out, "summary.json")}`);
  process.stdout.write(`${lines.join("\n")}\n`);
}
