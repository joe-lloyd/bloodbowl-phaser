import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import { readGameType } from "../../../src/game/variants/gameTypes";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { parseWeightFile } from "../../../src/simulation/ai/weights";
import type { Coach } from "../../../src/simulation/coach";
import type { Team } from "../../../src/types/Team";
import { playStudyGame } from "../catalogue-study/play";
import { labInventory } from "../policy-lab/teams";
import { luckLead } from "../policy-study/netOfLuck";
import { pairLegs, type PolicyJob } from "../policy-study/schedule";
import { runSeeds, SEED_OPTIONS, seedCommand } from "../seed-runner";

const { values } = parseArgs({
  options: {
    ...SEED_OPTIONS,
    games: { type: "string", default: "8" },
    out: { type: "string", default: "sim-results/pairs/pairs.jsonl" },
    plus: { type: "string", default: "" },
    minus: { type: "string", default: "" },
  },
});

const gameType = readGameType(values["game-type"]);
const { venues } = gameTypeRules(gameType);
const variants = labInventory(gameType);
const teams = new Map(variants.map((v) => [v.id, v.team]));
const { common } = seedCommand(values, import.meta.url);
const parts = `${values.out}.parts`;

function coachOf(name: "plus" | "minus"): Coach {
  const text = Buffer.from(values[name], "base64url").toString("utf8");
  const { weights, rosters, gameTypes } = parseWeightFile(
    parseJson(text, z.unknown())
  );
  return createPlannerCoach({ name, weights, rosters, gameTypes });
}

function teamOf(id: string): Team {
  const team = teams.get(id);
  if (!team) throw new Error(`No lab team ${id}`);
  return structuredClone(team);
}

function legsOf(unit: number): PolicyJob[] {
  const count = variants.length;
  const a = variants[unit % count];
  const b =
    variants[(unit + 1 + (Math.floor(unit / count) % (count - 1))) % count];
  if (!a || !b) throw new Error("The lab has too few teams");
  const options = { smoke: false, seedBase: 0, receivingBalance: false };
  return pairLegs({ a, b, pair: `unit-${String(unit)}`, seed: unit }, options);
}

async function playLeg(job: PolicyJob, unit: number) {
  const plus = coachOf("plus");
  const minus = coachOf("minus");
  const coaches: [Coach, Coach] =
    job.candidateSide === 0 ? [plus, minus] : [minus, plus];
  const format = { gameType, venue: venues[unit % venues.length] ?? venues[0] };
  const played = await playStudyGame(
    { ...job, inducements: true, format },
    parts,
    {
      teams: [teamOf(job.variantIds[0]), teamOf(job.variantIds[1])],
      coaches,
      trace: false,
    }
  );
  const [own, other] =
    job.candidateSide === 0 ? played.score : [played.score[1], played.score[0]];
  const points = own > other ? 1 : Number(own === other) / 2;
  const net = points - luckLead(played.luck, job.candidateSide);
  return { net, clean: played.completed && played.findings.length === 0 };
}

async function playUnit(unit: number) {
  const points: number[] = [];
  let excluded = false;
  for (const job of legsOf(unit)) {
    const leg = await playLeg(job, unit);
    points.push(leg.net);
    excluded ||= !leg.clean;
  }
  return { unit, points, excluded };
}

await runSeeds({
  ...common,
  settings: { gameType, plus: values.plus, minus: values.minus },
  play: playUnit,
  merge: (files) =>
    `${files.map((file) => readFileSync(file, "utf8").trim()).join("\n")}\n`,
});
