import { isDeepStrictEqual } from "node:util";

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { policySourceDigest, treeDigest } from "./fingerprint";
import { recoverVerifiedGames } from "../policy-lab/recover";
import { advancedInventory, teamFromVariant } from "../advanced-study/teams";
import { catalogueInventory } from "../catalogue-study/schedule";
import {
  type StudySides,
  playStudyGame,
  withInducementFlag,
} from "../catalogue-study/play";
import type { StudyGame } from "../catalogue-study/model";
import { replayStudyTrace } from "../catalogue-study/replay";
import { fnv1a } from "../../../src/headless/checksum";
import {
  type CandidateWeights,
  candidateFor,
  frozenOpponent,
  cutsBySide,
  readCandidateKind,
  readHardSamples,
} from "./candidate";
import {
  DEFAULT_WEIGHTS,
  GAME_TYPE_WEIGHTS,
  ROSTER_WEIGHTS,
  parseWeightFile,
} from "../../../src/simulation/ai/weights";
import type {
  Coach,
  CoachChoice,
  CoachContext,
} from "../../../src/simulation/coach";
import {
  policySchedule,
  limitPolicyBlocks,
  withDepletedPairs,
  withSkill,
} from "./schedule";
import { SkillType } from "../../../src/types/Skills";
import type { PolicyJob } from "./schedule";
import { inLookOrder, readPlayed, stopWhenClear } from "./clearSign";
import { processPool } from "./pool";
import { bundledWorkers } from "./bundle";
import {
  FROZEN_TEAM_SOURCES,
  type FrozenSide,
  loadFrozenSide,
  sideShops,
} from "./builders";
import { sppValuesFor } from "../../../src/game/progression/MatchStats";
import { createOpportunityLog } from "../policy-lab/evidence";
import { labInventory } from "../policy-lab/teams";
import { readGameType } from "../../../src/game/variants/gameTypes";
import { gameTypeRules } from "../../../src/game/variants/gameTypeRules";
import {
  SEVENS_FORMAT,
  type MatchFormat,
} from "../../../src/game/variants/activeMatch";
import { isVenue } from "../../../src/game/variants/pitchLayouts";
import type { Team } from "../../../src/types/Team";
import type {
  HeadlessCommand,
  PendingDecision,
} from "../../../src/headless/protocol";

const args = process.argv.slice(2);
const flag = (name: string, fallback: string) =>
  args.includes("--" + name)
    ? (args[args.indexOf("--" + name) + 1] ?? fallback)
    : fallback;
const entry = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(entry), "../../..");
const out = path.resolve(flag("out", "sim-results/skill-plans"));
const baseline = flag("baseline", "");
if (!baseline) throw new Error("--baseline must name the frozen source root");
const frozen = path.resolve(baseline);
const frozenAt = (bundle: string) => (file: string) =>
  pathToFileURL(bundle || path.join(frozen, file)).href;
const frozenUrl = frozenAt(flag("frozen-bundle", ""));
const runtime = args.includes("--tsx-workers") ? "tsx" : "bundle";
const lab = args.includes("--lab");
const logsPlans = lab && !args.includes("--no-plans");
const replayEvery = Number(flag("replay-every", "1"));
if (!Number.isSafeInteger(replayEvery) || replayEvery < 1)
  throw new Error("--replay-every needs a whole number from 1");
const stopSure = Number(flag("stop-sure", "0"));
if (stopSure !== 0 && !(stopSure > 0.5 && stopSure < 1))
  throw new Error("--stop-sure needs a chance between 0.5 and 1, such as 0.99");
const gameFile = (id: string) => path.join(out, "games", id + ".json");
const traceFile = (id: string) => path.join(out, "traces", id + ".json.gz");
const isReplayed = ({ id }: PolicyJob) =>
  Number.parseInt(fnv1a(id), 16) % replayEvery === 0;
const gameType = readGameType(flag("game-type", "sevens"));
const venues = gameTypeRules(gameType).venues;
const venueFlag = flag("venue", "");
if (venueFlag && !(isVenue(venueFlag) && venues.includes(venueFlag)))
  throw new Error(`--venue must be one of ${venues.join(", ")}`);
const formatFor = (seed: number): MatchFormat => ({
  gameType,
  venue:
    venues.find((v) => v === venueFlag) ??
    venues[seed % venues.length] ??
    venues[0],
});
const labVariants = lab ? labInventory(gameType) : null;
const variants = labVariants ?? advancedInventory(gameType);
const byId = new Map(variants.map((v) => [v.id, v]));
const snapshots = new Map(labVariants?.map((v) => [v.id, v.team]));
const getTeam = (id: string) => {
  const snapshot = snapshots.get(id);
  return snapshot
    ? structuredClone(snapshot)
    : teamFromVariant(byId.get(id)!, gameType);
};
const apothecaries = args.includes("--apothecary");
if (apothecaries && !gameTypeRules(gameType).draft.apothecary)
  throw new Error(`--apothecary: ${gameType} teams cannot hire one`);
function startingTeam(
  job: PolicyJob,
  side: 0 | 1,
  frozenSide: FrozenSide | null
): Team {
  const id = job.variantIds[side];
  const team =
    frozenSide && side !== job.candidateSide ? frozenSide.team(id) : getTeam(id);
  const absent = new Set(job.absent?.[side]);
  team.players = team.players.filter((player) => !absent.has(player.number));
  if (apothecaries) team.apothecary = true;
  return team;
}
function skillJobs(jobs: PolicyJob[]): PolicyJob[] {
  const skill = flag("skill", "");
  if (Object.values(SkillType).every((known) => known !== skill))
    throw new Error(`--skill needs a skill name; unknown: ${skill || "none given"}`);
  const kept = withSkill(jobs, (job, side) => startingTeam(job, side, null), skill);
  if (kept.length === 0) throw new Error(`No lab games carry ${skill}`);
  return kept;
}
function studySides(
  job: PolicyJob,
  coaches: [Coach, Coach],
  frozenSide: FrozenSide | null
): StudySides {
  const teams: [Team, Team] = [
    startingTeam(job, 0, frozenSide),
    startingTeam(job, 1, frozenSide),
  ];
  return frozenSide
    ? { teams, coaches, shops: sideShops(job.candidateSide, frozenSide) }
    : { teams, coaches };
}
const opponent = flag("opponent", "planner");
if (!["planner", "heuristic", "hard", "legend"].includes(opponent))
  throw new Error("Unsupported frozen opponent");

const candidateKind = readCandidateKind(flag("candidate", "planner"));
const hardSamples = readHardSamples(flag("hard-samples", ""), {
  candidate: candidateKind,
  opponent,
});

const candidateHardSamples = readHardSamples(flag("candidate-hard-samples", ""), {
  candidate: candidateKind,
  opponent: "none",
});
if (candidateHardSamples !== null && candidateKind !== "hard")
  throw new Error("--candidate-hard-samples needs a Hard candidate");

function weightsNamed(name: string): CandidateWeights | null {
  const file = flag(name, "");
  if (!file) return null;
  const text = readFileSync(path.resolve(file), "utf8");
  return parseWeightFile(JSON.parse(text));
}
const {
  weights: candidateWeights,
  rosters: candidateRosters,
  gameTypes: candidateGameTypes,
} = weightsNamed("weights") ?? {
  weights: DEFAULT_WEIGHTS,
  rosters: ROSTER_WEIGHTS,
  gameTypes: GAME_TYPE_WEIGHTS,
};
const baselineWeights = weightsNamed("baseline-weights");
if (baselineWeights && opponent !== "planner")
  throw new Error("--baseline-weights needs the planner as the opponent");
const candidateSamples = candidateHardSamples ?? hardSamples;
const candidateShape =
  candidateSamples === null ? null : { samples: candidateSamples };
const candidateCoach = () =>
  candidateFor(
    candidateKind,
    {
      weights: candidateWeights,
      rosters: candidateRosters,
      gameTypes: candidateGameTypes,
    },
    candidateShape
  );

function atomic(file: string, data: unknown) {
  writeFileSync(file + ".tmp", JSON.stringify(data));
  renameSync(file + ".tmp", file);
}
function dropGames(jobs: readonly PolicyJob[]) {
  for (const { id } of jobs) {
    rmSync(gameFile(id), { force: true });
    rmSync(traceFile(id), { force: true });
  }
}
const DECLARE = "declare-action";

function pendingDetail(pending: PendingDecision): string {
  if (pending.type === "reaction") return pending.skill;
  if (pending.type === "inducement-choice") return pending.kind;
  return pending.type === "foul-assists"
    ? `of-${String(pending.available)}`
    : pending.type;
}

function commandVerdict(command: HeadlessCommand): string | null {
  if (command.type === "use-reaction" || command.type === "use-apothecary")
    return command.accept ? "accept" : "decline";
  if (command.type === "choose-inducement")
    return command.playerId === undefined && command.spell === undefined
      ? "keep"
      : "use";
  if (command.type === "choose-interception")
    return command.playerId === undefined ? "pass" : "try";
  return command.type === "choose-foul-assists" ? String(command.count) : null;
}

function stepKey(command: HeadlessCommand): string | null {
  if (command.type === "throw-teammate")
    return `throw-teammate:swoop:${command.swoopFacing ?? "none"}`;
  return command.type === DECLARE && command.razzleDazzle
    ? `razzle-dazzle:${command.action}`
    : null;
}

function pushKey(context: CoachContext, command: HeadlessCommand) {
  const pending = context.point.pending;
  if (pending?.type !== "push-direction") return null;
  if (command.type !== "choose-push-direction") return null;
  const game = context.game.ctx.gameService;
  const from = game.getPlayerById(pending.attackerId)?.gridPosition;
  const at = game.getPlayerById(pending.defenderId)?.gridPosition;
  if (!from || !at) return null;
  if (Math.max(Math.abs(at.x - from.x), Math.abs(at.y - from.y)) !== 1)
    return null;
  const ahead =
    (command.x - at.x) * Math.sign(at.x - from.x) +
    (command.y - at.y) * Math.sign(at.y - from.y);
  return ahead >= 1 ? "push:usual" : "push:open";
}

function choiceKey(context: CoachContext, choice: CoachChoice) {
  const command = context.point.candidates[choice.index]?.commands[0];
  const step = command && (stepKey(command) ?? pushKey(context, command));
  if (step) return step;
  const pending = context.point.pending;
  const verdict = command && commandVerdict(command);
  return verdict && pending
    ? `${pending.type}:${pendingDetail(pending)}:${verdict}`
    : null;
}

function track(coach: Coach, collectPlans = false) {
  const selected: Record<string, number> = {};
  const opportunities = createOpportunityLog();
  let decisions = 0;
  let milliseconds = 0;
  const tracked: Coach = {
    name: coach.name,
    async choose(context) {
      const start = performance.now();
      const choice = await coach.choose(context);
      milliseconds += performance.now() - start;
      const command = context.point.candidates[choice.index]?.commands[0];
      if (collectPlans) opportunities.observe(context, choice, decisions);
      decisions++;
      if (
        command?.type === DECLARE &&
        choice.note?.startsWith("moves to feed")
      )
        selected["feedingSupport"] = (selected["feedingSupport"] ?? 0) + 1;
      if (command) {
        const key =
          command.type === DECLARE
            ? `declare:${command.action}${command.blockReplacement ? ":" + command.blockReplacement : ""}`
            : command.type === "special-action"
              ? `special:${command.action}`
              : command.type;
        selected[key] = (selected[key] ?? 0) + 1;
      }
      const chosen = choiceKey(context, choice);
      if (chosen) selected[chosen] = (selected[chosen] ?? 0) + 1;
      return choice;
    },
  };
  return {
    coach: tracked,
    selected,
    ...opportunities,
    get milliseconds() {
      return milliseconds;
    },
  };
}

const RUN_KEYS = [
  "sourceDigest",
  "baselineDigest",
  "node",
  "runtime",
  "opponent",
  "candidate",
  "candidateWeights",
  "candidateRosters",
  "candidateGameTypes",
  "baselineWeights",
  "hardSamples",
  "handOverCut",
  "candidateHardSamples",
  "apothecaries",
  "replayEvery",
  "jobs",
] as const;

function sameRun(previous: unknown, current: Record<string, unknown>) {
  if (typeof previous !== "object" || previous === null) return false;
  const saved = new Map(Object.entries(previous));
  return RUN_KEYS.every(
    (name) => JSON.stringify(saved.get(name)) === JSON.stringify(current[name])
  );
}

interface FormatActivator {
  activateMatchFormat: (format: MatchFormat) => void;
}

function activatesFormats(module: unknown): module is FormatActivator {
  return (
    typeof module === "object" &&
    module !== null &&
    "activateMatchFormat" in module &&
    typeof module.activateMatchFormat === "function"
  );
}

async function frozenFormats(): Promise<FormatActivator | null> {
  if (gameType === "sevens") return null;
  const module: unknown = await import(
    frozenUrl("src/game/variants/activeMatch.ts")
  );
  if (!activatesFormats(module))
    throw new Error("The frozen tree cannot switch game types");
  return module;
}

async function frozenTree(url: (file: string) => string): Promise<unknown> {
  return {
    ...(await import(url("src/simulation/commands/shared.ts"))),
    ...(await import(url("src/simulation/ai/search.ts"))),
    ...(await import(url("src/simulation/ai/planner.ts"))),
  };
}

async function replayedHash({ id, counters }: StudyGame): Promise<string> {
  const replay = await replayStudyTrace(traceFile(id));
  if (!isDeepStrictEqual(counters, replay.observations.counters))
    throw new Error("Replay event counters differ");
  return replay.hash;
}

if (args.includes("--worker")) {
  const legacy: Coach = {
    ...frozenOpponent(await frozenTree(frozenUrl), {
      opponent,
      hardSamples,
      weights: baselineWeights,
    }),
    name: "planner-frozen",
  };
  const frozenFormat = await frozenFormats();
  const frozenSide = lab
    ? await loadFrozenSide(frozenUrl, gameType, variants.map((v) => v.id))
    : null;
  process.on("message", async (job: PolicyJob | false) => {
    if (!job) {
      process.disconnect();
      return;
    }
    try {
      frozenFormat?.activateMatchFormat(job.format ?? SEVENS_FORMAT);
      const candidate = track(candidateCoach(), logsPlans);
      const old = track(legacy);
      const coaches: [Coach, Coach] =
        job.candidateSide === 0
          ? [candidate.coach, old.coach]
          : [old.coach, candidate.coach];
      const trace = isReplayed(job);
      const result = await playStudyGame(job, out, {
        ...studySides(job, coaches, frozenSide),
        trace,
      });
      const verifiedHash = trace ? await replayedHash(result) : null;
      atomic(gameFile(job.id), {
        ...result,
        ...job,
        verifiedHash,
        policyDecisions: {
          candidate: candidate.selected,
          frozen: old.selected,
        },
        policyMilliseconds: {
          candidate: candidate.milliseconds,
          frozen: old.milliseconds,
        },
        ...(lab && {
              opportunities: {
                legal: candidate.legal,
                proposed: candidate.proposed,
              },
              receipts: candidate.receipts,
            }),
      });
      process.send?.({ done: job.id });
    } catch (error) {
      process.send?.({ error: job.id + ": " + String(error) });
    }
  });
  process.send?.({ ready: true });
} else {
  const smoke = args.includes("--smoke");
  const seedBase = Number(flag("seed-base", "13000000"));
  if (
    !Number.isSafeInteger(seedBase) ||
    seedBase < 0 ||
    seedBase > 4_000_000_000
  )
    throw new Error("Invalid seed base");
  let jobs = policySchedule(variants, smoke, seedBase, lab);
  if (lab) {
    if (!args.includes("--no-depleted"))
      jobs = withDepletedPairs(jobs, getTeam);
    if (args.includes("--base-only"))
      jobs = jobs.filter((j) => j.development === "base");

    const blockLimit = Number(flag("blocks", "0"));
    if (!Number.isSafeInteger(blockLimit) || blockLimit < 0)
      throw new Error("Invalid block limit");
    if (blockLimit) {
      const sentinels = smoke
        ? ["Vampire", "Throw Team-mate", "Multiple Block"].flatMap(
            (capability) => {
              const variant = variants.find((v) => {
                const team = getTeam(v.id);
                return (
                  team.rosterName.includes(capability) ||
                  team.players.some((p) =>
                    p.skills.some((s) => s.type === capability)
                  )
                );
              });
              return variant ? variant.id : [];
            }
          )
        : [];
      jobs = limitPolicyBlocks(jobs, blockLimit, sentinels);
    }

    if (args.includes("--rosters")) {
      const listed = args[args.indexOf("--rosters") + 1] ?? "";
      const wanted = new Set(listed.split(",").map((name) => name.trim()));
      const known = new Set<string>(
        variants.map((v) => getTeam(v.id).rosterName)
      );
      const unknown = [...wanted].filter((name) => !known.has(name));
      if (!listed || listed.startsWith("--") || unknown.length > 0)
        throw new Error(
          `--rosters needs a comma-separated list of lab rosters; unknown: ${unknown.join(", ") || "none given"}`
        );
      jobs = jobs.filter((j) =>
        j.variantIds.some((id) => wanted.has(getTeam(id).rosterName))
      );
      if (jobs.length === 0) throw new Error(`No lab games for ${listed}`);
    }
    if (args.includes("--skill")) jobs = skillJobs(jobs);
    jobs = jobs.map((j) => ({
      ...j,
      persistentInjuries: args.includes("--league"),
    }));
  }
  if (smoke && !lab) {
    const special = new Set(
      variants
        .filter(
          (v) =>
            getTeam(v.id).rosterName.includes("Vampire") ||
            v.allocations.some((a) => a.skill === "Multiple Block")
        )
        .map((v) => v.id)
    );
    jobs = jobs
      .filter(
        (j) => special.has(j.variantIds[0]) || special.has(j.variantIds[1])
      )
      .slice(0, 96);
  }
  jobs = withInducementFlag(jobs, args);
  if (gameType !== "sevens")
    jobs = jobs.map((j) => ({ ...j, format: formatFor(j.seed) }));
  if (stopSure) jobs = inLookOrder(jobs);
  const workers = Number(flag("workers", "8"));
  if (!Number.isSafeInteger(workers) || workers < 1)
    throw new Error("Invalid worker count");
  const sourceDigest = policySourceDigest(root, lab);
  const baselineDigest = treeDigest(
    frozen,
    lab ? [...FROZEN_TEAM_SOURCES] : ["src"]
  );
  mkdirSync(path.join(out, "games"), { recursive: true });
  const { launch, frozenBundle } =
    runtime === "bundle"
      ? await bundledWorkers(entry, frozen, path.join(out, "worker"))
      : { launch: { entry, args: [] }, frozenBundle: "" };
  const inventory = catalogueInventory(gameType);
  const objectives = Object.fromEntries(
    inventory.teams.map((t) => [t.rosterName, sppValuesFor(t.rosterName)])
  );
  const manifest = {
    format: "bb7-policy-study-v1",
    created: new Date().toISOString(),
    host: hostname(),
    node: process.version,
    runtime,
    sourceDigest,
    telemetry: "live-gameplay-events-v1",
    baselineDigest,
    baselineRevision: flag("baseline-revision", "unspecified"),
    revision: flag("revision", "unspecified"),
    gameType,
    smoke,
    opponent,
    candidate: candidateKind,
    candidateWeights,
    candidateRosters,
    candidateGameTypes,
    ...(baselineWeights && { baselineWeights }),
    hardSamples,
    handOverCut: cutsBySide(await frozenTree(frozenAt(frozenBundle)), {
      candidate: candidateKind,
      opponent,
    }),
    ...(candidateHardSamples !== null && { candidateHardSamples }),
    ...(apothecaries && { apothecaries }),
    ...(replayEvery > 1 && { replayEvery }),
    workers,
    variants,
    inventory,
    objectives,
    jobs,
    ...(lab && {
          lab: true,
          blockSize: 8,
          context: args.includes("--league")
            ? "persistent-fixture"
            : "exhibition",
        }),
  };
  const file = path.join(out, "manifest.json");
  if (existsSync(file)) {
    const previous: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!sameRun(previous, manifest))
      throw new Error(
        "Source or schedule changed; use a fresh output directory"
      );
  } else atomic(file, manifest);
  const reuse = flag("reuse-run", "");
  if (reuse && !lab) throw new Error("Recovery requires --lab");
  if (reuse)
    await recoverVerifiedGames(
      path.resolve(reuse),
      path.resolve(flag("reuse-source", "")),
      root,
      out,
      manifest
    );
  const pending = jobs.filter((job) => !existsSync(gameFile(job.id)));
  const waiting = new Set(pending.map(({ id }) => id));
  const stop = stopWhenClear({
    jobs,
    saved: jobs.map(({ id }) => id).filter((id) => !waiting.has(id)),
    sure: stopSure,
    read: (id) => readPlayed(gameFile(id)),
  });
  const started = Date.now();
  const pool = { ...launch, args: [...args, ...launch.args] };
  await processPool(stopSure ? { ...pool, enough: stop.enough } : pool, pending, workers);
  const played = stop.played();
  if (played.size < jobs.length) {
    dropGames(jobs.filter(({ id }) => !played.has(id)));
    const kept = jobs.filter(({ id }) => played.has(id));
    const stoppedEarly = { planned: jobs.length, sure: stopSure };
    atomic(file, { ...manifest, jobs: kept, stoppedEarly });
    console.log(JSON.stringify({ done: played.size, total: played.size, stoppedEarly }));
  }
  atomic(path.join(out, "complete.json"), {
    games: played.size,
    seconds: (Date.now() - started) / 1000,
    verified: replayEvery === 1 ? true : `1 game in ${String(replayEvery)}`,
  });
}
