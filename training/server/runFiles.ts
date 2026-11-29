import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import type { MatchType } from "../../src/game/variants/gameTypes";
import { readCoverage } from "../../scripts/coach/action-coverage/model";
import type { BenchResult, RunSummary } from "../boundary/schemas";

export function readText(file: string): string | null {
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

const COUNTED = /^\{"done":(\d+),"total":(\d+)/;

export function progressOf(
  log: string,
  stages: readonly string[]
): RunSummary["progress"] {
  let stage = 0;
  let done = 0;
  let total = 0;
  for (const line of log.split("\n")) {
    const counted = COUNTED.exec(line);
    if (counted) {
      done = Number(counted[1]);
      total = Number(counted[2]);
      continue;
    }
    if (!line.startsWith('{"stage": ')) continue;
    stage++;
    done = 0;
    total = 0;
  }
  const at = Math.min(stage, stages.length - 1);
  return { stage: stages[at] ?? "", done, total };
}

export const coverageMatches = (file: string, gameType: MatchType) =>
  readCoverage(file).gameTypes[gameType]?.seeds.length ?? 0;

const sides = z.object({ coach: z.number(), vs: z.number() });
const gain = z.object({ mean: z.number(), low: z.number(), high: z.number() });
const benchSummary = z.object({
  matches: z.number(),
  fullTime: z.number(),
  placeGain: gain,
  meanPlace: sides,
  meanPoints: sides,
});
const benchFile = z.object({ summary: benchSummary });

export function benchResult(file: string): BenchResult {
  const { summary } = parseJson(readFileSync(file, "utf8"), benchFile);
  const { mean, low, high } = summary.placeGain;
  return {
    kind: "bench",
    matches: summary.matches,
    fullTime: summary.fullTime,
    placeGain: { value: mean, low, high },
    meanPlace: summary.meanPlace,
    meanPoints: summary.meanPoints,
  };
}
