import * as fs from "node:fs";
import path from "node:path";
import type { GameType } from "../../game/variants/gameTypes";
import type { RosterName } from "../../types/Team";
import type { Coach } from "../coach";
import type { JevStats } from "../coaches/jev";
import { type Finding, type MatchRecording, runMatch } from "../runMatch";
import { buildMatchDump, renderMatchHtml } from "../viewer";
import { type CoachName, makeCoach } from "./shared";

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

export interface MatchSummary {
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

export type BatchFinding = Finding & { file: string | null; seed: number };

export interface MatchResult {
  match: MatchSummary | null;
  findings: BatchFinding[];
  counts: Record<string, number>;
}

export function runner(options: RunOptions, stats: JevStats[]) {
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

const slug = (name: string) => name.toLowerCase().replaceAll(/[^a-z]+/g, "-");
