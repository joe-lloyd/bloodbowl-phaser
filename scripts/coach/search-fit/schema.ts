import { createReadStream, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { type FitBoard } from "./model";

const pairSchema = z.object({ hi: z.string(), lo: z.string(), gap: z.number(), se: z.number() });

const labelsSchema = z.object({ means: z.record(z.string(), z.number()), pairs: pairSchema.array() });

const optionSchema = z.object({ key: z.string(), value: z.number(), sens: z.number().array() });

const fitBoardSchema = z.object({
  id: z.string(),
  seed: z.number(),
  gameType: z.string(),
  labels: labelsSchema,
  hard: z.string().nullable(),
  options: optionSchema.array(),
});

export interface Logged extends FitBoard {
  us: string;
  save: string;
}

const loggedSchema = fitBoardSchema.extend({ us: z.string(), save: z.string() });

export const readLoggedPart = (file: string): Logged[] => parseJson(readFileSync(file, "utf8"), loggedSchema.array());

export interface Shard {
  index: number;
  count: number;
}

export const EVERY_LINE: Shard = { index: 0, count: 1 };

async function* linesOf(file: string, shard: Shard): AsyncGenerator<string> {
  let n = 0;
  const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  for await (const line of lines) {
    if (line.length === 0) continue;
    if (n % shard.count === shard.index) yield line;
    n++;
  }
}

export async function* readLogged(file: string, shard: Shard): AsyncGenerator<Logged> {
  for await (const line of linesOf(file, shard)) yield parseJson(line, loggedSchema);
}

export async function readFitBoards(files: readonly string[]): Promise<FitBoard[]> {
  const out: FitBoard[] = [];
  for (const file of files) for await (const line of linesOf(file, EVERY_LINE)) out.push(parseJson(line, fitBoardSchema));
  return out;
}

export const shardOf = (text: string): Shard => {
  const [index = 0, count = 1] = text.split("/").map(Number);
  if (!(index >= 0 && count >= 1 && index < count)) throw new Error(`--shard ${text}: want k/n with 0 <= k < n`);
  return { index, count };
};
