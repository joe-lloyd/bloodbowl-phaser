import { z } from "zod";
import { DEFAULT_WEIGHTS, type Weights } from "../../src/simulation/ai/weights";
import {
  FOUR_TEAM_MATCH_TYPES,
  GAME_TYPES,
} from "../../src/game/variants/gameTypes";
import { RosterName } from "../../src/types/Team";
import { SECRET_ROSTER_NAMES } from "../../src/data/secretLeague/secretRosterNames";

export type WeightName = keyof Weights;

const isWeightName = (name: string): name is WeightName =>
  Object.hasOwn(DEFAULT_WEIGHTS, name);

function nonEmpty<T>(items: readonly T[]): [T, ...T[]] {
  const [first, ...rest] = items;
  if (first === undefined) throw new Error("Expected at least one value");
  return [first, ...rest];
}

export const WEIGHT_NAMES = nonEmpty(
  Object.keys(DEFAULT_WEIGHTS).filter(isWeightName)
);
export const TUNABLE_ROSTERS = nonEmpty(Object.values(RosterName));
export const ALL_ROSTERS = nonEmpty([
  ...TUNABLE_ROSTERS,
  ...SECRET_ROSTER_NAMES,
]);
export const MATCH_TYPES = [
  ...GAME_TYPES,
  ...FOUR_TEAM_MATCH_TYPES,
] as const;

const weightName = z.enum(WEIGHT_NAMES);
const gameType = z.enum(GAME_TYPES);
const matchType = z.enum(MATCH_TYPES);
const tunableRoster = z.enum(TUNABLE_ROSTERS);
const anyRoster = z.enum(ALL_ROSTERS);
const text = z.string();
const count = z.number();
const bucketId = z.string().regex(/^[a-z_]+:[a-z]+$/);
const overrides = z.partialRecord(weightName, z.number());

export const layersSchema = z.object({
  weights: overrides,
  rosters: z.partialRecord(tunableRoster, overrides),
  gameTypes: z.partialRecord(gameType, overrides),
});
export type Layers = z.infer<typeof layersSchema>;

const layer = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("gameType"), gameType }),
  z.object({ kind: z.literal("roster"), roster: tunableRoster }),
]);
export type Layer = z.infer<typeof layer>;

const setBy = z.enum(["default", "game type", "roster"]);

const plannerWeight = z.object({
  name: weightName,
  label: text,
  group: text,
  description: text,
  defaultValue: count,
  bounds: z.tuple([count, count]),
  value: count,
  setBy,
  overrides: z.array(z.object({ layer, value: count })),
  plans: z.array(z.object({ plan: text, value: count })),
});

const evaluationFeature = z.object({
  name: text,
  label: text,
  description: text,
  defaultValue: count,
  value: count,
});

const weightsView = z.object({
  matchType,
  roster: anyRoster.nullable(),
  groups: z.array(z.object({ id: text, title: text, summary: text })),
  planner: z.array(plannerWeight),
  evaluation: z.array(evaluationFeature),
  current: layersSchema,
});
export type WeightsView = z.infer<typeof weightsView>;

const skillUse = z.enum(["chooses", "prices", "engine", "ignores"]);

const teamSkill = z.object({ name: text, use: skillUse, note: text });

const position = z.object({
  name: text,
  cost: count,
  maxAllowed: count.nullable(),
  stats: z.object({ MA: count, ST: count, AG: count, PA: count, AV: count }),
  keywords: z.array(text),
  skills: z.array(teamSkill),
});

const build = z.object({
  name: text,
  build: text,
  rerolls: count,
  players: z.array(z.object({ position: text, count })),
});

const teamView = z.object({
  roster: anyRoster,
  matchType,
  tier: count,
  rerollCost: count,
  apothecary: z.boolean(),
  specialRules: z.array(text),
  positions: z.array(position),
  builds: z.array(build),
  draft: z.object({
    budget: count,
    minPlayers: count,
    maxPlayers: count,
    maxNonLinemen: count.nullable(),
  }),
  weights: z.array(
    plannerWeight.pick({ name: true, label: true, value: true, setBy: true })
  ),
});
export type TeamView = z.infer<typeof teamView>;

const teamSummary = z.object({
  roster: anyRoster,
  tier: count,
  secret: z.boolean(),
  positions: count,
  ignored: count,
});

export const CANDIDATE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const candidateId = z.string().max(60).regex(CANDIDATE_ID);

export const aboutSchema = z.object({
  name: z.string().trim().min(1).max(60),
  note: z.string().max(2000),
  savedAt: text,
});

const change = z.object({
  layer,
  weight: weightName,
  current: count.nullable(),
  candidate: count.nullable(),
});
export type Change = z.infer<typeof change>;

const candidateSummary = aboutSchema.extend({
  id: candidateId,
  changes: count,
});
export type CandidateSummary = z.infer<typeof candidateSummary>;

const candidate = candidateSummary.extend({
  layers: layersSchema,
  diff: z.array(change),
});
export type Candidate = z.infer<typeof candidate>;

export const BENCH_COACHES = [
  "planner",
  "standard",
  "hard",
  "hard-hand-set",
  "legend",
  "heuristic",
] as const;
const benchCoach = z.enum(BENCH_COACHES);
const games = (low: number, high: number) =>
  z.number().int().min(low).max(high);
const studyRosters = z.array(tunableRoster).max(TUNABLE_ROSTERS.length);

export const runRequestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("pilot"), candidate: candidateId, gameType }),
  z.object({ kind: z.literal("full"), candidate: candidateId }),
  z.object({
    kind: z.literal("study"),
    candidate: candidateId,
    gameType,
    rosters: studyRosters.default([]),
    replicates: bucketId.optional(),
  }),
  z.object({
    kind: z.literal("coverage"),
    gameType: matchType,
    games: games(8, 20_000),
  }),
  z.object({
    kind: z.literal("bench"),
    coach: benchCoach,
    vs: benchCoach,
    games: games(4, 4000),
  }),
]);
export type RunRequest = z.infer<typeof runRequestSchema>;

const runKind = z.enum(
  nonEmpty(runRequestSchema.options.map((option) => option.shape.kind.value))
);
const runFields = z.object({
  kind: runKind,
  candidate: candidateId
    .optional()
    .describe("pilot, full and study: the saved candidate's id"),
  gameType: matchType
    .optional()
    .describe("pilot and study: any game type but deathbowl; coverage: any"),
  rosters: studyRosters
    .optional()
    .describe(
      "study: the teams whose games it plays, every team when left out"
    ),
  replicates: bucketId
    .optional()
    .describe(
      "study: the flagged team-feature bucket, such as dodge_share:none, whose replication this is"
    ),
  games: z
    .number()
    .int()
    .optional()
    .describe("coverage: 8 to 20,000 matches; bench: 4 to 4,000"),
  coach: benchCoach.optional().describe("bench: the coach it measures"),
  vs: benchCoach.optional().describe("bench: the coach it plays against"),
});
const labKind = z.enum(["pilot", "full", "study"]);
export type LabKind = z.infer<typeof labKind>;
export type LabRequest = Extract<RunRequest, { kind: LabKind }>;

export const RUN_ID = /^[a-z]+-\d{8}-\d{6}(?:-\d+)?$/;
const runId = z.string().regex(RUN_ID);
const estimate = z.object({ value: count, low: count, high: count });
const interval = z.object({ low: count, high: count });
const rosterChange = z.object({
  roster: text,
  games: count,
  blocks: count,
  change: count,
  interval: interval.nullable(),
});

const bucketChange = z.object({
  id: bucketId,
  label: text,
  games: count,
  change: estimate,
  scored: z.boolean(),
  flagged: z.boolean(),
  rosters: z.array(tunableRoster),
});

export const labResultSchema = z.object({
  kind: z.literal("lab"),
  stage: text,
  gameType,
  games: count,
  pooled: estimate,
  plain: estimate.nullable().default(null),
  buckets: z.array(bucketChange).default([]),
  featuresRecorded: z.boolean().default(true),
  rosters: z.array(rosterChange),
});
export type LabResult = z.infer<typeof labResultSchema>;

const sides = z.object({ coach: count, vs: count });
const benchResult = z.object({
  kind: z.literal("bench"),
  matches: count,
  fullTime: count,
  placeGain: estimate,
  meanPlace: sides,
  meanPoints: sides,
});
export type BenchResult = z.infer<typeof benchResult>;

const coverageResult = z.object({
  kind: z.literal("coverage"),
  gameType: matchType,
  matches: count,
});

export const runResultSchema = z.discriminatedUnion("kind", [
  labResultSchema,
  coverageResult,
  benchResult,
]);
export type RunResult = z.infer<typeof runResultSchema>;

const runSummary = z.object({
  id: runId,
  request: runRequestSchema,
  candidateName: text.nullable(),
  seed: count.nullable(),
  startedAt: text,
  state: z.enum(["running", "finished", "failed", "cancelled"]),
  progress: z.object({ stage: text, done: count, total: count }),
});
export type RunSummary = z.infer<typeof runSummary>;

const runDetail = runSummary.extend({
  log: z.array(text),
  result: runResultSchema.nullable(),
});
export type RunDetail = z.infer<typeof runDetail>;

const judgedRun = z.object({ id: runId, kind: labKind });
const judgedType = z.object({
  gameType,
  run: judgedRun.nullable(),
  games: count,
  change: estimate.nullable(),
});
const judgedBucket = bucketChange.extend({
  replication: z
    .object({ games: count, change: estimate, stands: z.boolean() })
    .nullable(),
  replicationRunning: z.boolean(),
  replicationStopped: z.boolean(),
});

const judgement = z.object({
  candidate: candidateId,
  gameTypes: z.array(judgedType),
  pooled: estimate.nullable(),
  plain: estimate.nullable(),
  buckets: z.array(judgedBucket),
  featuresRecorded: z.boolean(),
  verdict: z.enum(["passes", "fails", "replicate", "incomplete"]),
  reasons: z.array(text),
});
export type Judgement = z.infer<typeof judgement>;

const names = z.array(text);
const use = z.object({ name: text, label: text, offered: count, used: count });
const skillCount = use.extend({ use: skillUse.nullable() });
const actionGap = z.object({ name: text, label: text, rosters: names });
const skillGap = actionGap.extend({ use: skillUse.nullable() });
const source = z.object({
  id: text,
  label: text,
  modified: text,
  commit: text.nullable(),
  gameTypes: z.array(matchType),
  play: text.nullable(),
});
const rosterCoverage = z.object({
  roster: text,
  matches: count,
  actions: z.array(use),
  skills: z.array(skillCount),
});

const coverageView = z.object({
  sources: z.array(source),
  source: text.nullable(),
  head: text,
  gameType: matchType,
  matches: count,
  neverUsedSkills: z.array(skillGap),
  neverChosenActions: z.array(actionGap),
  rosters: z.array(rosterCoverage),
});
export type CoverageView = z.infer<typeof coverageView>;

export const TRAINING_GAME_TYPES = ["all", ...GAME_TYPES] as const;

export const trainingRequestSchema = z.object({
  gameType: z
    .enum(TRAINING_GAME_TYPES)
    .default("all")
    .describe("one game type, or all of them in turn"),
  rounds: z
    .number()
    .int()
    .min(1)
    .max(1000)
    .nullable()
    .default(null)
    .describe("stop after this many rounds; null runs until stopped"),
  games: games(200, 80_000)
    .default(2400)
    .describe("the games each round plays on the fleet to choose its step"),
  from: candidateId
    .nullable()
    .default(null)
    .describe("start from this saved candidate instead of the current weights"),
});
export type TrainingRequest = z.infer<typeof trainingRequestSchema>;

const weightStep = z.object({
  gameType,
  weight: weightName,
  from: count,
  to: count,
});
export type WeightStep = z.infer<typeof weightStep>;

const variety = z.object({
  candidate: count,
  current: count,
  interval: interval.nullable(),
  fewer: z.boolean().exactOptional(),
});
export type VarietyCheck = z.infer<typeof variety>;

export const guardRowSchema = z.object({
  roster: text,
  actions: variety,
  skills: variety,
});
export type GuardRow = z.infer<typeof guardRowSchema>;

const replication = z.object({
  bucket: text,
  result: labResultSchema.nullable(),
});

const roundView = z.object({
  round: count,
  gameType,
  startedAt: text,
  state: z.enum([
    "playing",
    "confirming",
    "replicating",
    "accepted",
    "rejected",
    "no step",
    "failed",
    "stopped",
  ]),
  progress: z.object({ done: count, total: count }).nullable(),
  seeds: z.object({
    gradient: count,
    confirmation: count.nullable(),
    flags: text,
  }),
  gradient: z
    .object({ units: count, games: count, change: count, error: count })
    .nullable(),
  expected: count.nullable(),
  changes: z.array(weightStep),
  scorecard: labResultSchema.nullable(),
  replications: z.array(replication),
  guard: z.array(guardRowSchema),
  reason: text,
  candidate: candidateId.nullable(),
});
export type RoundView = z.infer<typeof roundView>;

const trainingView = z.object({
  state: z.enum(["idle", "running", "paused", "stopped", "finished"]),
  loop: z
    .object({
      id: text,
      request: trainingRequestSchema,
      startedAt: text,
      ended: z.object({ at: text, reason: text }).nullable(),
    })
    .nullable(),
  pause: text.nullable(),
  rounds: z.array(roundView),
});
export type TrainingView = z.infer<typeof trainingView>;

const square = z.object({ x: count, y: count });

const xrayOption = z.object({
  key: text,
  player: text,
  text,
  target: text.nullable(),
  tier: text,
  value: count,
  own: count,
  path: z.array(square),
  also: z.array(square),
});
export type XrayOption = z.infer<typeof xrayOption>;

const heatCell = square.extend({
  worth: count,
  role: text.nullable(),
  reach: count.nullable(),
});
export type HeatCell = z.infer<typeof heatCell>;

const xrayParts = z.record(text, z.partialRecord(weightName, count));
export type XrayParts = z.infer<typeof xrayParts>;

const heatMap = z.record(text, z.array(heatCell));
const stripPoints = z.array(z.object({ at: count, pick: text }));
const ballAt = square.extend({ carrier: text.nullable() });

const xrayPlayer = square.extend({
  id: text,
  ours: z.boolean(),
  name: text,
  number: count,
  standing: text,
  stats: z.object({ MA: count, ST: count, AG: count, PA: count, AV: count }),
  skills: z.array(text),
});

const hardOption = z.object({
  key: text,
  text,
  to: square.nullable(),
  mean: count,
  scores: z.array(count),
  cut: count,
  parts: z.record(text, count),
});
export type HardOption = z.infer<typeof hardOption>;

export const xrayBoardSchema = z.object({
  id: text,
  title: text,
  group: text,
  gameType: matchType,
  turn: count,
  half: count,
  pitch: z.object({
    us: text,
    width: count,
    height: count,
    attacks: z.enum(["left", "right"]),
    players: z.array(xrayPlayer),
    balls: z.array(ballAt),
  }),
  options: z.array(xrayOption),
  parts: xrayParts,
  matter: z.array(weightName),
  strips: z.partialRecord(weightName, stripPoints),
  heat: heatMap,
  hard: z.array(hardOption).nullable(),
  samples: count,
});
export type XrayBoard = z.infer<typeof xrayBoardSchema>;

export const xrayFileSchema = z.object({
  commit: text,
  computedAt: text,
  boards: z.array(xrayBoardSchema),
});

const xrayWeight = plannerWeight.pick({
  name: true,
  label: true,
  value: true,
  bounds: true,
});
export type XrayWeight = z.infer<typeof xrayWeight>;

const xrayView = z.object({
  commit: text,
  computedAt: text,
  boards: z.array(z.object({ id: text, title: text, group: text })),
  board: xrayBoardSchema
    .extend({
      weights: z.array(xrayWeight),
      labels: z.record(text, text),
      features: z.record(text, text),
    })
    .nullable(),
});
export type XrayView = z.infer<typeof xrayView>;

const xrayPricing = z.object({ board: text, weights: overrides });

const tool = <Input extends z.ZodType, Output extends z.ZodType>(
  description: string,
  input: Input,
  output: Output
) => ({ description, input, output });

const empty = z.object({});
const byId = z.object({ id: candidateId });

export const TOOLS = {
  list_weights: tool(
    "Every planner weight and board-evaluation feature, grouped by what it makes the coach do, with its default, tuning bounds and value after the game-type and roster layers merge.",
    z.object({
      matchType: matchType.default("sevens"),
      roster: anyRoster.optional(),
    }),
    weightsView
  ),
  list_teams: tool(
    "Every roster with its tier and how many of its skills the coach ignores.",
    empty,
    z.object({ teams: z.array(teamSummary) })
  ),
  get_team: tool(
    "One roster's positions, stats and skills, with how the coach uses each skill, its computer-team builds, the draft rules and the weights that differ for it.",
    z.object({ roster: anyRoster, matchType: matchType.default("sevens") }),
    teamView
  ),
  list_candidates: tool(
    "Saved candidate weight sets.",
    empty,
    z.object({ candidates: z.array(candidateSummary) })
  ),
  get_candidate: tool(
    "One candidate weight set and every change it makes against the current weights.",
    byId,
    candidate
  ),
  save_candidate: tool(
    "Save a candidate weight set under a name. The same name replaces the earlier one. Layers hold only the values that differ from the defaults, and every value must sit inside its tuning bounds. Leave out rosters or gameTypes to keep the current ones; an empty object clears them.",
    aboutSchema.pick({ name: true, note: true }).extend({
      layers: layersSchema.partial({ rosters: true, gameTypes: true }),
    }),
    candidate
  ),
  delete_candidate: tool(
    "Delete a saved candidate weight set.",
    byId,
    z.object({ deleted: candidateId })
  ),
  start_run: tool(
    "Start a run on Daily Driver or the fleet. pilot plays 192 paired games of a candidate against the current weights on fixed seeds; full is the whole Sevens lab; study plays fresh seeds of one game type, kept to the named rosters' games when any are named; coverage counts which actions and skills each roster used; bench plays four-seat Deathbowl matches between two coaches.",
    runFields,
    runDetail
  ),
  list_runs: tool(
    "Every run, newest first, with its state and progress.",
    empty,
    z.object({ runs: z.array(runSummary) })
  ),
  get_run: tool(
    "One run with its progress, the end of its log and, once finished, its result. A lab run's result is its scorecard from score.py: the points-share change against the current weights net of dice luck, pooled, per team-feature bucket and per roster, with 95% intervals, and the plain pooled change beside it.",
    z.object({ id: runId }),
    runDetail
  ),
  cancel_run: tool(
    "Stop a running run on every machine it uses.",
    z.object({ id: runId }),
    runDetail
  ),
  judge_candidate: tool(
    "Judge a candidate across Sevens, Street, Gutter and Beach Bowl from its latest finished lab run in each, preferring fresh-seed runs, with score.py, net of dice luck. It passes when every game type has a run, the change pooled over them is not below zero and no game type's interval lies wholly below zero. A team-feature bucket with 60 or more team-matches whose interval lies wholly below zero is flagged: replicate it with a study per game type of the bucket's rosters, naming the bucket in replicates. It fails only if the replication is wholly below zero too. Roster rows are a diagnostic.",
    byId,
    judgement
  ),
  start_training: tool(
    "Start the training loop. Agents: ask the owner first, every time, and always set rounds. Each round perturbs every tunable weight of one game type at once, plays the plus and minus versions against the current weights on fresh paired seeds across the fleet, steps towards the better one and confirms the step with a fresh lab study. A step that passes the ship rule and the coverage guard is saved as a candidate. It runs for the rounds given or until stopped, one game type or all of them in turn, and never changes the game's code.",
    trainingRequestSchema,
    trainingView
  ),
  stop_training: tool(
    "Stop the training loop and the job its current round is running.",
    empty,
    trainingView
  ),
  get_training: tool(
    "The training loop's state and every round of the newest loop, newest first: what it changed, the confirmation scorecard, the coverage guard and the candidate it saved.",
    empty,
    trainingView
  ),
  get_pull_request_text: tool(
    "The pull request text for a candidate the training loop kept: its weight changes, the evidence from each round that kept them and the commands that reproduce the confirmation. The loop never opens the pull request itself.",
    byId,
    z.object({ title: text, body: text })
  ),
  get_xray: tool(
    "One every-option board as the planner sees it, from the file the X-ray precompute wrote: the pitch, the options best first with each price split by weight, which option wins along each weight that matters, each player's role worth per square and Hard's end-of-turn scores. Leave out board for the first one.",
    z.object({ board: text.optional() }),
    xrayView
  ),
  price_xray: tool(
    "Price an every-option board again with some weights changed: the options best first and each player's role worth per square.",
    xrayPricing,
    z.object({ options: z.array(xrayOption), heat: heatMap })
  ),
  split_xray: tool(
    "Split each option's price on an every-option board by weight, with some weights changed. Only the weights that matter on that board are split.",
    xrayPricing,
    z.object({ parts: xrayParts })
  ),
  get_coverage: tool(
    "Which actions each roster was offered and chose, and which skills it held and used, for one game type, from a coverage run. Leave out source for the newest that has the game type.",
    z.object({
      gameType: matchType.default("sevens"),
      source: text.optional(),
      roster: text.optional(),
    }),
    coverageView
  ),
};

export type ToolName = keyof typeof TOOLS;
export type ToolInput<N extends ToolName> = z.infer<(typeof TOOLS)[N]["input"]>;
export type ToolOutput<N extends ToolName> = z.infer<
  (typeof TOOLS)[N]["output"]
>;

export const TOOL_NAMES = nonEmpty(Object.keys(TOOLS).filter(isToolName));

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(TOOLS, name);
}
