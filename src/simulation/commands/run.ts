import type { GameType } from "../../game/variants/gameTypes";
import * as fs from "node:fs";
import path from "node:path";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { forkWorkers } from "./workers";
import type { RosterName } from "../../types/Team";
import { type Coach } from "../coach";
import { type JevStats } from "../coaches/jev";
import {
  type Finding,
  type FindingKind,
  type MatchRecording,
  runMatch,
} from "../runMatch";
import { createCoachRng } from "../rng";
import { buildMatchDump, renderIndexHtml, renderMatchHtml } from "../viewer";
import { type CoachName, makeCoach } from "./shared";

export const BLOCKING: ReadonlySet<FindingKind> = new Set([
  "invariant",
  "engine-error",
  "no-candidates",
  "budget-exhausted",
]);

export interface RunOptions {
  games: number;
  seed: number;
  rosters: RosterName[];
  home: CoachName;
  away: CoachName;
  maxCommands?: number;
  out: string;
  record: "all" | "failures" | "none";
  concurrency: number;
  strict: boolean;

  html: boolean;

  gameType?: GameType;
}

interface MatchSummary {
  file: string | null;
  seed: number;
  rosters: [string, string];
  score: [number, number];
  phase: string;
  commands: number;
  ms: number;
  findings: number;
  hash: string;
}

export interface PlannedMatch {
  seed: number;
  rosters: [RosterName, RosterName];
}

export function planMatches(
  options: Pick<RunOptions, "seed" | "games" | "rosters">
): PlannedMatch[] {
  const pairing = createCoachRng(options.seed);
  return Array.from({ length: options.games }, (_, i) => ({
    seed: options.seed + i,
    rosters: [pairing.pick(options.rosters), pairing.pick(options.rosters)],
  }));
}

type BatchFinding = Finding & { file: string | null; seed: number };

interface MatchResult {
  match: MatchSummary | null;
  findings: BatchFinding[];
  counts: Record<string, number>;
}

function runner(options: RunOptions, stats: JevStats[]) {
  const coaches: [Coach, Coach] = [
    makeCoach(options.home, stats),
    makeCoach(options.away, stats),
  ];
  return async (job: PlannedMatch): Promise<MatchResult> => {
    const started = Date.now();
    let recording: MatchRecording;
    try {
      recording = await runMatch({
        ...job,
        coaches,
        ...(options.maxCommands !== undefined && { maxCommands: options.maxCommands }),
        ...(options.gameType !== undefined && { gameType: options.gameType }),
      });
    } catch (error) {
      return { match: null, findings: [runnerThrew(error, job.seed)], counts: {} };
    }
    const ms = Date.now() - started;
    const file = await keepRecording(options, job, recording);
    const counts: Record<string, number> = {};
    countCommands(counts, recording);
    return {
      match: {
        ...job,
        file,
        score: recording.final.score,
        phase: recording.final.phase,
        commands: recording.steps.length,
        ms,
        findings: recording.findings.length,
        hash: recording.final.hash,
      },
      findings: recording.findings.map((item) => ({ ...item, file, seed: job.seed })),
      counts,
    };
  };
}

export async function batchWorker(): Promise<number> {
  if (!process.send) throw new Error("A batch worker needs a parent process");
  await new Promise<void>((finish, fail) => {
    process.once("disconnect", finish);
    process.once("message", (options: RunOptions) => {
      const play = runner(options, []);
      process.on("message", (job: PlannedMatch) => {
        play(job).then((result) => process.send?.(result), fail);
      });
      process.send?.("ready");
    });
  });
  return 0;
}

type Collect = (result: MatchResult) => void;

async function parallelMatches(
  options: RunOptions,
  plan: PlannedMatch[],
  collect: Collect
): Promise<void> {
  let next = 0;
  await forkWorkers(
    {
      entry: fileURLToPath(new URL("../cli.ts", import.meta.url)),
      args: ["batch-worker"],
      execArgv: ["--single-threaded-gc", "--import", "tsx"],
      count: Math.min(options.concurrency, plan.length, availableParallelism()),
    },
    (child, finish, fail) => {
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
    }
  );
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

function runnerThrew(
  error: unknown,
  seed: number
): Finding & { file: null; seed: number } {
  return {
    kind: "engine-error",
    key: "engine-error:runner-threw",
    message:
      error instanceof Error ? (error.stack ?? error.message) : String(error),
    step: -1,
    phase: "?",
    turn: "?",
    file: null,
    seed,
  };
}

async function keepRecording(
  options: RunOptions,
  { seed, rosters }: PlannedMatch,
  recording: MatchRecording
): Promise<string | null> {
  const keep =
    options.record === "all" ||
    (options.record === "failures" && recording.findings.length > 0);
  if (!keep) return null;
  const file = path.join(
    options.out,
    `${String(seed)}-${slug(rosters[0])}-vs-${slug(rosters[1])}.json`
  );
  fs.writeFileSync(file, JSON.stringify(recording));
  if (options.html) {
    fs.writeFileSync(
      file.replace(/\.json$/, ".html"),
      renderMatchHtml(await buildMatchDump(recording))
    );
  }
  return file;
}

function countCommands(
  counts: Record<string, number>,
  recording: MatchRecording
): void {
  for (const step of recording.steps) {
    if (step.ok)
      counts[step.command.type] = (counts[step.command.type] ?? 0) + 1;
  }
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

const slug = (name: string) => name.toLowerCase().replaceAll(/[^a-z]+/g, "-");
