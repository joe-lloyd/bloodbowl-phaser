import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { byCodeUnit } from "../../../src/game/core/order";
import { luckLead } from "./netOfLuck";
import type { PolicyJob } from "./schedule";

const LOOK_EVERY = 20;
const FIRST_LOOK = 40;
const WINNERS_PLAY = 1 / 2;

const rankOf = (pair: string) =>
  createHash("sha256").update(`look ${pair}`).digest().readUInt32BE(0);

export const inLookOrder = <Job extends { pair: string }>(jobs: readonly Job[]): Job[] =>
  jobs
    .map((job) => ({ job, rank: rankOf(job.pair) }))
    .sort((a, b) => a.rank - b.rank || byCodeUnit(a.job.pair, b.job.pair))
    .map(({ job }) => job);

function normalShare(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const terms = [0.31938153, -0.356563782, 1.781477937, -1.821255978, 1.330274429];
  const tail = terms.reduceRight((sum, term) => (sum + term) * t, 0);
  const above = (tail * Math.exp((-z * z) / 2)) / Math.sqrt(2 * Math.PI);
  return z >= 0 ? 1 - above : above;
}

function chanceNotBelow(changes: readonly number[], planned: number): number {
  const played = changes.length;
  const mean = changes.reduce((sum, change) => sum + change, 0) / played;
  const squares = changes.reduce((sum, change) => sum + (change - mean) ** 2, 0);
  const error = Math.sqrt(squares / (played - 1) / played);
  const spread = error * Math.sqrt(1 - played / planned);
  if (spread === 0) return mean < 0 ? 0 : 1;
  return normalShare(mean / spread);
}

interface Plan {
  planned: number;
  sure: number;
}

function isClear(changes: readonly number[], { planned, sure }: Plan): boolean {
  const played = changes.length;
  if (played < FIRST_LOOK || played >= planned || played % LOOK_EVERY !== 0) return false;
  const chance = chanceNotBelow(changes, planned);
  return chance < 1 - sure || (chance > sure && played >= planned * WINNERS_PLAY);
}

const sideSchema = z.union([z.literal(0), z.literal(1)]);
const luckSchema = z.object({
  roll: z.string(),
  side: sideSchema,
  rolls: z.number(),
  successes: z.number(),
  chance: z.number(),
});
const scoreSchema = z.tuple([z.number(), z.number()]);
const playedSchema = z.object({
  score: scoreSchema,
  candidateSide: sideSchema,
  luck: z.array(luckSchema),
});
type Played = z.infer<typeof playedSchema>;

export const readPlayed = (file: string): Played =>
  parseJson(readFileSync(file, "utf8"), playedSchema);

function blockChange(games: readonly Played[]): number {
  const net = games.map(({ score, luck, candidateSide: side }) => {
    const [own, other] = side === 0 ? score : [score[1], score[0]];
    const points = own > other ? 1 : Number(own === other) / 2;
    return points - luckLead(luck, side);
  });
  return net.reduce((sum, points) => sum + points, 0) / net.length - 1 / 2;
}

interface Stopping {
  jobs: readonly Pick<PolicyJob, "id" | "pair">[];
  saved: readonly string[];
  sure: number;
  read: (id: string) => Played;
}

interface Stop {
  enough: (id: string) => boolean;
  played: () => ReadonlySet<string>;
}

export function stopWhenClear({ jobs, saved, sure, read }: Stopping): Stop {
  const blocks = new Map<string, string[]>();
  for (const { pair, id } of jobs) blocks.set(pair, [...(blocks.get(pair) ?? []), id]);
  const order = [...blocks.values()];
  const plan = { planned: order.length, sure };
  const done = new Set(saved);
  const changes: number[] = [];
  let clear = false;
  return {
    enough: (id) => {
      done.add(id);
      while (!clear) {
        const next = order[changes.length];
        if (!next?.every((game) => done.has(game))) break;
        changes.push(blockChange(next.map((game) => read(game))));
        clear = isClear(changes, plan);
      }
      return clear;
    },
    played: () =>
      new Set(clear ? order.slice(0, changes.length).flat() : jobs.map(({ id }) => id)),
  };
}
