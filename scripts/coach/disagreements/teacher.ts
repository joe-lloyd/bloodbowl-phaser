import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { readBoard } from "../../../src/simulation/ai/board";
import { type hardCut, type Option, sampleSeed, scorePlayout, shortlist } from "../../../src/simulation/ai/search";
import { plannerWeights } from "../../../src/simulation/ai/planner";
import { createPlayoutMemo } from "../../../src/simulation/ai/playoutMemo";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { PLANNER, type Root } from "./boards";
import { type Choice, choiceOf, type Drawing, drawingOf, type Situation, situationOf } from "./describe";

export interface Budget {
  samples: number;
  options: number;
  seed: number;
}

export interface Scored {
  choice: Choice;
  mean: number;
  sd: number;
}

export interface Lesson {
  situation: Situation;
  drawing: Drawing;
  options: Scored[];
  best: number;
  gap: number;
  se: number;
  clear: boolean;
}

const NOISE_FACTOR = 2;

export const meanOf = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

export function spreadOf(values: readonly number[]): number {
  const mean = meanOf(values);
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / Math.max(1, values.length - 1));
}

export interface Sampling {
  root: Root;
  options: readonly Option[];
  seeds: readonly number[];
  cut: ReturnType<typeof hardCut>;
}

export async function playouts({ root, options, seeds, cut }: Sampling): Promise<number[][]> {
  const columns = options.map((): number[] => []);
  const memo = createPlayoutMemo();
  for (const seed of seeds)
    for (const [k, { index, activation }] of options.entries())
      columns[k]?.push(
        await scorePlayout({ root: { save: root.save, since: [] }, us: root.us, index, seed, openingPlan: activation, cut, memo })
      );
  return columns;
}

export const seedsFrom = (base: number, first: number, count: number) =>
  Array.from({ length: count }, (_, i) => sampleSeed(base, first + i));

export function bestRival(columns: readonly number[][]): number {
  let best = 1;
  for (const [k, column] of columns.entries()) if (k > 0 && meanOf(column) > meanOf(columns[best] ?? [])) best = k;
  return best;
}

interface Confirmation {
  gap: number;
  se: number;
  clear: boolean;
}

async function confirm(sampling: Sampling): Promise<Confirmation> {
  const [planner = [], rival = []] = await playouts(sampling);
  const diffs = rival.map((v, i) => v - (planner[i] ?? 0));
  const gap = meanOf(diffs);
  const se = spreadOf(diffs) / Math.sqrt(Math.max(1, diffs.length));
  return { gap, se, clear: gap > NOISE_FACTOR * se };
}

export async function gapOf(sampling: Sampling, columns: readonly number[][], best: number): Promise<Confirmation> {
  const rival = sampling.options[best];
  const planner = sampling.options[0];
  if (!rival || !planner || meanOf(columns[best] ?? []) <= meanOf(columns[0] ?? []))
    return { gap: meanOf(columns[best] ?? []) - meanOf(columns[0] ?? []), se: 0, clear: false };
  return confirm({ ...sampling, options: [planner, rival] });
}

export async function teach(root: Root, budget: Budget): Promise<Lesson | null> {
  const game = new HeadlessGame({ matchSave: root.save, lazySnapshots: true });
  const point = await enumerateDecision(game, null);
  const board = readBoard(game, root.us);
  const options = shortlist({ game, point }, plannerWeights({ game, point }, PLANNER), budget.options);
  if (options.length < 2) return null;
  const firsts = point.candidates.map((candidate) => candidate.commands[0]);
  const toAct = new Set(firsts.flatMap((c) => (c.type === "declare-action" ? [c.playerId] : [])));
  const situation = situationOf(board, toAct.size);
  const drawing = drawingOf(board);
  const choices = options.map(({ activation }) => choiceOf(board, activation));
  const columns = await playouts({ root, options, seeds: seedsFrom(budget.seed, 0, budget.samples), cut: undefined });
  const best = bestRival(columns);
  const fresh = { root, options, seeds: seedsFrom(budget.seed, budget.samples, budget.samples), cut: undefined };
  return {
    situation,
    drawing,
    options: choices.map((choice, k) => ({ choice, mean: meanOf(columns[k] ?? []), sd: spreadOf(columns[k] ?? []) })),
    best,
    ...(await gapOf(fresh, columns, best)),
  };
}
