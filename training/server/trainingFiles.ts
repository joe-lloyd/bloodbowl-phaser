import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { GAME_TYPES } from "../../src/game/variants/gameTypes";
import {
  labResultSchema,
  layersSchema,
  trainingRequestSchema,
} from "../boundary/schemas";
import { readText } from "./runFiles";
import { signsSchema } from "./spsa";

const loopSchema = z.object({
  id: z.string(),
  request: trainingRequestSchema,
  startedAt: z.string(),
  start: layersSchema,
});
export type LoopRecord = z.infer<typeof loopSchema>;

const endSchema = z.object({
  at: z.string(),
  kind: z.enum(["stopped", "finished"]),
  reason: z.string(),
});
export type EndRecord = z.infer<typeof endSchema>;

const roundSchema = z.object({
  round: z.number(),
  gameType: z.enum(GAME_TYPES),
  startedAt: z.string(),
  center: layersSchema,
  signs: signsSchema,
  perturbation: z.number(),
  seed: z.number(),
});
export type RoundRecord = z.infer<typeof roundSchema>;

const jobSchema = z.object({
  id: z.string(),
  kind: z.enum(["gradient", "confirm", "replicate"]),
  bucket: z.string().nullable().default(null),
  seed: z.number(),
  flags: z.string().default(""),
  baseline: layersSchema.nullable().default(null),
  pid: z.number(),
  startedAt: z.string(),
});
export type JobRecord = z.infer<typeof jobSchema>;

const proposalSchema = z.object({
  gradient: z.object({
    units: z.number(),
    games: z.number(),
    change: z.number(),
    error: z.number(),
  }),
  layers: layersSchema.nullable(),
  gain: z.number().nullable().default(null),
});
export type Proposal = z.infer<typeof proposalSchema>;

const outcomeSchema = z.object({
  verdict: z.enum(["accepted", "rejected", "no step", "failed"]),
  reason: z.string(),
  candidate: z.string().nullable(),
  layers: layersSchema.nullable(),
  finishedAt: z.string(),
});
export type Outcome = z.infer<typeof outcomeSchema>;

export interface Round {
  dir: string;
  record: RoundRecord;
}

export interface JobFolder {
  dir: string;
  record: JobRecord;
}

function readRecord<Value>(
  file: string,
  schema: z.ZodType<Value>
): Value | null {
  const text = readText(file);
  return text === null ? null : parseJson(text, schema);
}

export function writeRecord(file: string, value: unknown): void {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

const folders = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];

export const loopsIn = (root: string): LoopRecord[] =>
  folders(root).flatMap(
    (name) => readRecord(path.join(root, name, "loop.json"), loopSchema) ?? []
  );

export const endFile = (root: string, loop: LoopRecord) =>
  path.join(root, loop.id, "end.json");

export const endOf = (root: string, loop: LoopRecord) =>
  readRecord(endFile(root, loop), endSchema);

export const roundsDir = (root: string, loop: LoopRecord) =>
  path.join(root, loop.id, "rounds");

export function roundsOf(root: string, loop: LoopRecord): Round[] {
  const dir = roundsDir(root, loop);
  return folders(dir)
    .flatMap((name) => {
      const record = readRecord(
        path.join(dir, name, "round.json"),
        roundSchema
      );
      return record ? { dir: path.join(dir, name), record } : [];
    })
    .sort((a, b) => a.record.round - b.record.round);
}

export const jobsOf = (round: Round): JobFolder[] =>
  folders(round.dir).flatMap((name) => {
    const dir = path.join(round.dir, name);
    const record = readRecord(path.join(dir, "job.json"), jobSchema);
    return record ? { dir, record } : [];
  });

export const outcomeOf = (round: Round) =>
  readRecord(path.join(round.dir, "outcome.json"), outcomeSchema);

export const proposalOf = (round: Round) =>
  readRecord(path.join(round.dir, "proposal.json"), proposalSchema);

export const resultFile = (job: JobFolder) => path.join(job.dir, "result.json");

export const cachedResult = (job: JobFolder) =>
  readRecord(resultFile(job), labResultSchema);
