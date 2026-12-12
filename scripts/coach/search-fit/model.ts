export interface Pair {
  hi: string;
  lo: string;
  gap: number;
  se: number;
}

export interface Labels {
  means: Readonly<Record<string, number>>;
  pairs: readonly Pair[];
}

export interface PricedOption {
  key: string;
  value: number;
  sens: readonly number[];
}

export interface FitBoard {
  id: string;
  seed: number;
  gameType: string;
  labels: Labels;
  hard: string | null;
  options: readonly PricedOption[];
}

const MAX_STEP = Math.log(1.5);
const NOISE = 2;

export const halfOf = (seed: number): "tune" | "held-out" => (Math.floor(seed / 4) % 2 === 0 ? "tune" : "held-out");

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

const normalCdf = (z: number) => sigmoid(1.702 * z);

function pairWeight({ gap, se }: Pick<Pair, "gap" | "se">): number {
  if (se > 0) return Math.abs(2 * normalCdf(gap / se) - 1);
  return gap === 0 ? 0 : 1;
}

interface Term {
  weight: number;
  margin: number;
  slope: readonly number[];
}

const width = (boards: readonly FitBoard[]) => boards.find((b) => b.options.length > 0)?.options[0]?.sens.length ?? 0;

function optionIn(board: FitBoard, key: string, size: number): PricedOption {
  return board.options.find((o) => o.key === key) ?? { key, value: 0, sens: Array.from({ length: size }, () => 0) };
}

function termOf(board: FitBoard, pair: Pair, size: number): Term {
  const [hi, lo] = pair.gap >= 0 ? [pair.hi, pair.lo] : [pair.lo, pair.hi];
  const a = optionIn(board, hi, size);
  const b = optionIn(board, lo, size);
  return {
    weight: pairWeight(pair),
    margin: a.value - b.value,
    slope: a.sens.map((s, j) => s - (b.sens[j] ?? 0)),
  };
}

function teacherBest(labels: Labels): string | null {
  let best: string | null = null;
  for (const [key, mean] of Object.entries(labels.means)) if (best === null || mean > (labels.means[best] ?? -Infinity)) best = key;
  return best;
}

export type PairScope = "all" | "best";

function pairsIn(labels: Labels, scope: PairScope): readonly Pair[] {
  if (scope === "all") return labels.pairs;
  const best = teacherBest(labels);
  return labels.pairs.filter((p) => p.hi === best || p.lo === best);
}

export function termsOf(boards: readonly FitBoard[], scope: PairScope): Term[] {
  const size = width(boards);
  return boards.flatMap((board) => pairsIn(board.labels, scope).map((pair) => termOf(board, pair, size)));
}

const softplus = (x: number) => (x > 30 ? x : Math.log1p(Math.exp(x)));
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, j) => sum + v * (b[j] ?? 0), 0);

export interface Problem {
  terms: readonly Term[];
  temperature: number;
  lambda: number;
  theta: readonly number[];
}

function lossAt(problem: Problem, step: readonly number[]): number {
  const { terms, temperature, lambda, theta } = problem;
  const data = terms.reduce((sum, t) => sum + t.weight * softplus(-(t.margin + dot(t.slope, step)) / temperature), 0);
  const prior = theta.reduce((sum, v, j) => sum + (v + (step[j] ?? 0)) ** 2, 0);
  return data / Math.max(1, terms.length) + lambda * prior;
}

export function fitTemperature(terms: readonly Term[]): number {
  const loss = (logT: number) => terms.reduce((sum, t) => sum + t.weight * softplus(-t.margin / Math.exp(logT)), 0);
  let [lo, hi] = [Math.log(1e-3), Math.log(1e4)];
  for (let i = 0; i < 80; i++) {
    const a = lo + (hi - lo) / 3;
    const b = hi - (hi - lo) / 3;
    if (loss(a) <= loss(b)) hi = b;
    else lo = a;
  }
  return Math.exp((lo + hi) / 2);
}

interface Curvature {
  gradient: number[];
  hessian: number[][];
}

interface Bend {
  pull: number;
  bend: number;
  slope: readonly number[];
}

function addTerm(curvature: Curvature, { pull, bend, slope }: Bend): void {
  for (const [i, gi] of slope.entries()) {
    if (gi === 0) continue;
    curvature.gradient[i] = (curvature.gradient[i] ?? 0) + pull * gi;
    const row = curvature.hessian[i] ?? [];
    for (const [j, gj] of slope.entries()) row[j] = (row[j] ?? 0) + bend * gi * gj;
  }
}

function curvatureAt(problem: Problem, step: readonly number[]): Curvature {
  const { terms, temperature, lambda, theta } = problem;
  const scale = 1 / Math.max(1, terms.length);
  const curvature: Curvature = {
    gradient: theta.map((v, j) => 2 * lambda * (v + (step[j] ?? 0))),
    hessian: theta.map((_, i) => theta.map((__, j) => (i === j ? 2 * lambda : 0))),
  };
  for (const t of terms) {
    const x = (t.margin + dot(t.slope, step)) / temperature;
    addTerm(curvature, {
      pull: (-t.weight * sigmoid(-x) * scale) / temperature,
      bend: (t.weight * sigmoid(x) * sigmoid(-x) * scale) / temperature ** 2,
      slope: t.slope,
    });
  }
  return curvature;
}

const times = (matrix: readonly (readonly number[])[], v: readonly number[]) => matrix.map((row) => dot(row, v));

function solve(matrix: readonly (readonly number[])[], rhs: readonly number[]): number[] {
  const x = rhs.map(() => 0);
  let r = [...rhs];
  let p = [...r];
  let rr = dot(r, r);
  for (let k = 0; k < 4 * rhs.length && rr > 1e-20; k++) {
    const ap = times(matrix, p);
    const alpha = rr / dot(p, ap);
    for (const [i, pi] of p.entries()) x[i] = (x[i] ?? 0) + alpha * pi;
    r = r.map((ri, i) => ri - alpha * (ap[i] ?? 0));
    const next = dot(r, r);
    p = r.map((ri, i) => ri + (next / rr) * (p[i] ?? 0));
    rr = next;
  }
  return x;
}

const clamp = (v: number) => Math.max(-MAX_STEP, Math.min(MAX_STEP, v));

function newtonMove(problem: Problem, step: readonly number[]): number[] {
  const { gradient, hessian } = curvatureAt(problem, step);
  const delta = solve(hessian, gradient.map((g) => -g));
  const before = lossAt(problem, step);
  let size = 1;
  for (let tries = 0; tries < 12; tries++) {
    const next = step.map((v, j) => clamp(v + size * (delta[j] ?? 0)));
    if (lossAt(problem, next) <= before) return next;
    size /= 2;
  }
  return [...step];
}

export function fitStep(problem: Problem): number[] {
  let step = problem.theta.map(() => 0);
  for (let i = 0; i < 40; i++) {
    const next = newtonMove(problem, step);
    const moved = Math.max(0, ...next.map((v, j) => Math.abs(v - (step[j] ?? 0))));
    step = next;
    if (moved < 1e-6) break;
  }
  return step;
}

export function pickAt(board: FitBoard, step: readonly number[]): string | null {
  let best: PricedOption | null = null;
  let bestValue = -Infinity;
  for (const option of board.options) {
    const value = option.value + dot(option.sens, step);
    if (value > bestValue) [best, bestValue] = [option, value];
  }
  return best?.key ?? null;
}


function withinNoise(labels: Labels, a: string, b: string): boolean {
  const pair = labels.pairs.find((p) => (p.hi === a && p.lo === b) || (p.hi === b && p.lo === a));
  return pair !== undefined && Math.abs(pair.gap) <= NOISE * pair.se;
}

export interface Judged {
  agrees: boolean;
  regret: number | null;
  hardMatch: boolean | null;
}

export function judge(board: FitBoard, pick: string | null): Judged {
  const best = teacherBest(board.labels);
  const mine = pick === null ? undefined : board.labels.means[pick];
  const top = best === null ? undefined : board.labels.means[best];
  if (pick === null || best === null || mine === undefined || top === undefined)
    return { agrees: false, regret: null, hardMatch: board.hard === null ? null : pick === board.hard };
  return {
    agrees: pick === best || withinNoise(board.labels, best, pick),
    regret: top - mine,
    hardMatch: board.hard === null ? null : pick === board.hard,
  };
}
