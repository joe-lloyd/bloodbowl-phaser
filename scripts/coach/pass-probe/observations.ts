import { readFileSync } from "node:fs";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { teamTelemetrySchema } from "../../../src/boundary/schemas/TeamTelemetry";
import { type TeamTelemetry } from "../../../src/simulation/telemetry";

const CHOICE_KINDS = ["pass", "handoff", "carrier", "end-turn", "other"] as const;
export type ChoiceKind = (typeof CHOICE_KINDS)[number];

export const PASS_REASONS = ["passed", "outranked", "below-zero", "progress-filter", "receiver-moved"] as const;
export type PassReason = (typeof PASS_REASONS)[number];

export interface Gain {
  diff: number;
  se: number;
  ran: number;
}

export interface OracleResult extends Gain {
  band: number;
  ahead: number;
  canScore: boolean;
}

export interface PassChance {
  turn: string;
  turnsLeft: number;
  carrierGoal: number;
  receivers: number;
  scoringReceivers: number;
  reason: PassReason;
  gap: number | null;
  standard: ChoiceKind;
  shortlistPass: boolean;
  hard: ChoiceKind | null;
  oracle: OracleResult | null;
}

export interface RushChance {
  turnsLeft: number;
  rushes: number;
  chance: number;
  carrierThreat: boolean;
  took: boolean | null;
  oracle: Gain | null;
}

export interface HalfEnd {
  half2: boolean;
  run: boolean;
  handoff: boolean;
  pass: boolean;
  deep: boolean;
  transferTried: boolean;
  scored: boolean;
  shortBy: number | null;
}

export interface TeamLog {
  roster: string;
  offered: number;
  standardPasses: number;
  standardHandoffs: number;
  receiverMoves: number;
  hardRuns: number;
  passChances: PassChance[];
  rushChances: RushChance[];
  halfEnds: HalfEnd[];
}

export interface ProbedTeam {
  log: TeamLog;
  telemetry: TeamTelemetry;
}

export interface ProbedMatch {
  gameType: string;
  seed: number;
  completed: boolean;
  compared: boolean;
  teams: ProbedTeam[];
}

export const emptyLog = (roster: string): TeamLog => ({
  roster,
  offered: 0,
  standardPasses: 0,
  standardHandoffs: 0,
  receiverMoves: 0,
  hardRuns: 0,
  passChances: [],
  rushChances: [],
  halfEnds: [],
});

const gainShape = { diff: z.number(), se: z.number(), ran: z.number() };
const kind = z.enum(CHOICE_KINDS);

const passChanceSchema: z.ZodType<PassChance> = z.object({
  turn: z.string(),
  turnsLeft: z.number(),
  carrierGoal: z.number(),
  receivers: z.number(),
  scoringReceivers: z.number(),
  reason: z.enum(PASS_REASONS),
  gap: z.number().nullable(),
  standard: kind,
  shortlistPass: z.boolean(),
  hard: kind.nullable(),
  oracle: z.object({ ...gainShape, band: z.number(), ahead: z.number(), canScore: z.boolean() }).nullable(),
});

const rushChanceSchema: z.ZodType<RushChance> = z.object({
  turnsLeft: z.number(),
  rushes: z.number(),
  chance: z.number(),
  carrierThreat: z.boolean(),
  took: z.boolean().nullable(),
  oracle: z.object(gainShape).nullable(),
});

const halfEndSchema: z.ZodType<HalfEnd> = z.object({
  half2: z.boolean(),
  run: z.boolean(),
  handoff: z.boolean(),
  pass: z.boolean(),
  deep: z.boolean(),
  transferTried: z.boolean(),
  scored: z.boolean(),
  shortBy: z.number().nullable(),
});

const teamLogSchema: z.ZodType<TeamLog> = z.object({
  roster: z.string(),
  offered: z.number(),
  standardPasses: z.number(),
  standardHandoffs: z.number(),
  receiverMoves: z.number(),
  hardRuns: z.number(),
  passChances: passChanceSchema.array(),
  rushChances: rushChanceSchema.array(),
  halfEnds: halfEndSchema.array(),
});

const probedMatchSchema: z.ZodType<ProbedMatch> = z.object({
  gameType: z.string(),
  seed: z.number(),
  completed: z.boolean(),
  compared: z.boolean(),
  teams: z.object({ log: teamLogSchema, telemetry: teamTelemetrySchema }).array(),
});

const probeFileSchema = z.object({ gameType: z.string(), matches: probedMatchSchema.array() });

export const readProbedMatch = (file: string): ProbedMatch => parseJson(readFileSync(file, "utf8"), probedMatchSchema);

export const readProbeFile = (file: string): ProbedMatch[] =>
  parseJson(readFileSync(file, "utf8"), probeFileSchema).matches;

export type Held = ReadonlyMap<string, readonly boolean[]>;

const measuresSchema = z.record(z.string(), z.boolean().array());

export function readMeasures(file: string): Held {
  const held = parseJson(readFileSync(file, "utf8"), measuresSchema);
  return new Map(Object.entries(held));
}
