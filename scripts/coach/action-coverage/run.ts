import { parseArgs } from "node:util";
import { runSeeds, SEED_OPTIONS, seedCommand } from "../seed-runner";
import { playLabel } from "./findings";
import { type CoverageCoach, type CoveragePlay, TEAM_SOURCES, coverageOf, readPlayedMatch } from "./model";
import { coverageMatches } from "./play";

const { values } = parseArgs({
  options: {
    ...SEED_OPTIONS,
    out: { type: "string", default: "sim-results/coverage/sevens.json" },
    "hard-samples": { type: "string" },
    teams: { type: "string", default: "starting" },
  },
});

function coachOf(samples: string | undefined): CoverageCoach {
  if (samples === undefined) return { level: "planner" };
  const count = Number(samples);
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("--hard-samples must be a whole number above zero");
  return { level: "hard", samples: count };
}

function teamsOf(value: string): CoveragePlay["teams"] {
  const known = TEAM_SOURCES.find((source) => source === value);
  if (!known) throw new Error(`unknown --teams "${value}" (${TEAM_SOURCES.join(" | ")})`);
  return known;
}

const { gameType, common } = seedCommand(values, import.meta.url);
const play: CoveragePlay = { coach: coachOf(values["hard-samples"]), teams: teamsOf(values.teams), held: "pitch" };

await runSeeds({
  ...common,
  settings: { gameType, play: playLabel(play) },
  play: coverageMatches(gameType, play),
  merge: (files) => JSON.stringify(coverageOf(files.map((file) => readPlayedMatch(file)), play)),
});
