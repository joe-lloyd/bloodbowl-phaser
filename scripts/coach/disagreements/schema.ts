import { readFileSync } from "node:fs";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { playerStatsSchema } from "../../../src/boundary/schemas/PlayerStats";
import { GAME_TYPES, type GameType } from "../../../src/game/variants/gameTypes";
import { ACTION_KINDS, type Choice, type Drawing, type Situation } from "./describe";
import { type Lesson, type Scored } from "./teacher";

const square = z.object({ x: z.number(), y: z.number() });

const choiceSchema: z.ZodType<Choice> = z.object({
  kind: z.enum(ACTION_KINDS),
  intent: z.string(),
  price: z.number(),
  rolls: z.string().array(),
  carrier: z.boolean(),
  from: square,
  aim: square.nullable(),
});

const teamPlayerSchema = z.object({
  number: z.number(),
  stats: playerStatsSchema,
  skills: z.object({ type: z.string() }).array(),
});

const situationSchema: z.ZodType<Situation> = z.object({
  ball: z.enum(["ours", "theirs", "loose", "none"]),
  carrierToGoal: z.number().nullable(),
  lead: z.number(),
  half: z.union([z.literal(1), z.literal(2)]),
  turnsLeft: z.number(),
  rerolls: z.number(),
  acted: z.number(),
  toAct: z.number(),
  team: z.object({ players: teamPlayerSchema.array() }),
});

const drawingSchema: z.ZodType<Drawing> = z.object({
  cols: z.number(),
  rows: z.number(),
  pieces: z.object({ x: z.number(), y: z.number(), ours: z.boolean(), down: z.boolean() }).array(),
  ball: square.nullable(),
  attacksRight: z.boolean(),
});

const scoredSchema: z.ZodType<Scored> = z.object({ choice: choiceSchema, mean: z.number(), sd: z.number() });

const lessonSchema: z.ZodType<Lesson> = z.object({
  situation: situationSchema,
  drawing: drawingSchema,
  options: scoredSchema.array(),
  best: z.number(),
  gap: z.number(),
  se: z.number(),
  clear: z.boolean(),
});

export interface MinedMatch {
  seed: number;
  gameType: GameType;
  declarations: number;
  skipped: number;
  lessons: Lesson[];
}

const minedMatchSchema: z.ZodType<MinedMatch> = z.object({
  seed: z.number(),
  gameType: z.enum(GAME_TYPES),
  declarations: z.number(),
  skipped: z.number(),
  lessons: lessonSchema.array(),
});

const minedFileSchema = z.object({ format: z.literal("coach-disagreements-1"), matches: minedMatchSchema.array() });

export const readMinedMatch = (file: string): MinedMatch => parseJson(readFileSync(file, "utf8"), minedMatchSchema);

export const readMinedFile = (file: string): MinedMatch[] =>
  parseJson(readFileSync(file, "utf8"), minedFileSchema).matches;

export interface Position {
  seed: number;
  lesson: number;
  board: number;
  us: string;
  save: string;
}

const positionsSchema: z.ZodType<Position[]> = z
  .object({ seed: z.number(), lesson: z.number(), board: z.number(), us: z.string(), save: z.string() })
  .array();

export const readPositions = (file: string): Position[] =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .flatMap((line) => parseJson(line, positionsSchema));
