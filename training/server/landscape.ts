import type { GameType } from "../../src/game/variants/gameTypes";
import type { Layers } from "../boundary/schemas";
import { moved, stepsOf, unitsOf } from "./spsa";

const CURVATURE = 0.0025;
const TYPICAL_SLOPE = 0.003;
const REACH = 0.2;

export interface Evidence {
  from: Layers;
  to: Layers;
  gain: number;
  error: number;
}

const sum = (values: readonly number[]) => values.reduce((total, v) => total + v, 0);
const squared = (point: readonly number[]) => sum(point.map((v) => v * v));
const minus = (a: readonly number[], b: readonly number[]) => a.map((v, i) => v - (b[i] ?? 0));
const steppable = (point: readonly number[]) => point.map((v) => (Number.isFinite(v) ? v : 0));

function solved(matrix: readonly (readonly number[])[], vector: readonly number[]): number[] {
  const rows = matrix.map((row, i) => [...row, vector[i] ?? 0]);
  const size = vector.length;
  for (const [col, pivot] of rows.entries())
    for (const [i, row] of rows.entries()) {
      const factor = i === col ? 0 : (row[col] ?? 0) / (pivot[col] ?? 1);
      if (factor !== 0) rows[i] = row.map((v, j) => v - factor * (pivot[j] ?? 0));
    }
  return rows.map((row, i) => (row[size] ?? 0) / (row[i] ?? 1));
}

export interface Step {
  layers: Layers;
  gain: number;
}

export function bestStep(center: Layers, gameType: GameType, evidence: readonly Evidence[]): Step {
  const origin = unitsOf(center, gameType);
  const at = (layers: Layers) => steppable(minus(unitsOf(layers, gameType), origin));
  const matrix = origin.map((_, i) => origin.map((__, j) => (i === j ? TYPICAL_SLOPE ** -2 : 0)));
  const vector = origin.map(() => 0);
  for (const { from, to, gain, error } of evidence) {
    const [a, b] = [at(to), at(from)];
    const way = minus(a, b);
    const slope = gain + CURVATURE * (squared(a) - squared(b));
    for (const [i, x] of way.entries()) {
      const pull = x / error ** 2;
      vector[i] = (vector[i] ?? 0) + pull * slope;
      matrix[i] = (matrix[i] ?? []).map((v, j) => v + pull * (way[j] ?? 0));
    }
  }
  const slopes = solved(matrix, vector);
  const best = slopes.map((slope) => Math.max(-REACH, Math.min(REACH, slope / (2 * CURVATURE))));
  const layers = moved(center, { gameType, steps: stepsOf(best) });
  const step = at(layers);
  const rise = sum(step.map((x, i) => x * (slopes[i] ?? 0)));
  return { layers, gain: rise - CURVATURE * squared(step) };
}
