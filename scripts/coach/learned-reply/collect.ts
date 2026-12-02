import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import { playStudyGame } from "../catalogue-study/play";
import { readGameType } from "../../../src/game/variants/gameTypes";
import { BUDGETS, createSearchCoach } from "../../../src/simulation/ai/search";
import type { Coach } from "../../../src/simulation/coach";
import { REPLY_INPUTS } from "../../../src/simulation/ai/replyFeatures";
import {
  type SearchLog,
  emptyLog,
  loggingPlayouts,
  recordingChoices,
} from "./searchLog";
import { labGame } from "./labGame";

const { values } = parseArgs({
  options: {
    games: { type: "string", default: "1" },
    seed: { type: "string", default: "1" },
    out: { type: "string", default: "sim-results/learned-reply" },
    "game-type": { type: "string", default: "sevens" },
  },
});
const games = Number(values.games);
const firstSeed = Number(values.seed);
const out = path.resolve(values.out);
const gameType = readGameType(values["game-type"]);
function hardFor(log: SearchLog, side: 0 | 1): Coach {
  return recordingChoices(
    createSearchCoach({
      name: "hard",
      budget: { samples: BUDGETS.hard.samples, options: BUDGETS.hard.options },
      playouts: loggingPlayouts(log, side),
    }),
    log
  );
}

const rounded = (x: number) => Math.round(x * 10_000) / 10_000;

function linesOf(log: SearchLog): string[] {
  return [
    ...log.searches.map((s) =>
      JSON.stringify({
        t: "s",
        ...s,
        plans: undefined,
        kind: s.plans ? "declare" : "answer",
      })
    ),
    ...log.rows.map((r) =>
      JSON.stringify({
        t: "r",
        s: r.search,
        seed: r.seed,
        tw: r.twin ? 1 : 0,
        v: r.traces.map((trace) => [
          trace.final,
          trace.handover?.value ?? null,
          trace.handover?.inputs.map((x) => rounded(x)) ?? null,
        ]),
      })
    ),
  ];
}

mkdirSync(out, { recursive: true });
for (let seed = firstSeed; seed < firstSeed + games; seed++) {
  const { job, teams } = labGame(gameType, seed);
  const [first, second] = teams;
  const log = emptyLog();
  const started = performance.now();
  const result = await playStudyGame(job, out, [first, second], [
    hardFor(log, 0),
    hardFor(log, 1),
  ]);
  const header = JSON.stringify({
    t: "g",
    id: job.id,
    gameType,
    seed,
    rosters: [first.rosterName, second.rosterName],
    score: result.score,
    commands: result.commands,
    ms: performance.now() - started,
    inputs: REPLY_INPUTS,
  });
  writeFileSync(
    path.join(out, `${job.id}.jsonl.gz`),
    gzipSync([header, ...linesOf(log)].join("\n") + "\n")
  );
  const seconds = Math.round((performance.now() - started) / 1000);
  process.stdout.write(
    `${job.id} searches=${String(log.searches.length)} rows=${String(log.rows.length)} s=${String(seconds)}\n`
  );
}
