import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { type FitBoard, fitStep, type PairScope, fitTemperature, halfOf, judge, type Judged, pickAt, termsOf } from "./model";
import { readFitBoards } from "./schema";
import { FREE_WEIGHTS, readTheta, type Theta, thetaFile } from "./weights";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    weights: { type: "string" },
    lambda: { type: "string" },
    pairs: { type: "string", default: "all" },
    out: { type: "string", default: "sim-results/search-fit/weights.json" },
  },
});

const scopeOf = (text: string): PairScope => {
  if (text === "all" || text === "best") return text;
  throw new Error(`--pairs ${text}: want all or best`);
};
const scope = scopeOf(values.pairs);

const LAMBDAS = [0.1, 0.03, 0.01, 0.003, 0.001, 0.0003];

const meanCi = (xs: readonly number[]) => {
  const n = Math.max(1, xs.length);
  const mean = xs.reduce((s, v) => s + v, 0) / n;
  const sd = Math.sqrt(xs.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, n - 1));
  return { mean, half: (1.96 * sd) / Math.sqrt(n) };
};

const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(4)}`;
const pct = (part: number, whole: number) => `${(whole === 0 ? 0 : (100 * part) / whole).toFixed(1)}%`;

function summary(label: string, judged: readonly Judged[]): string {
  const regrets = judged.flatMap((j) => (j.regret === null ? [] : [j.regret]));
  const hard = judged.filter((j) => j.hardMatch !== null);
  const { mean, half } = meanCi(regrets);
  return [
    label.padEnd(22),
    String(judged.length).padStart(5),
    pct(judged.filter((j) => j.agrees).length, judged.length).padStart(7),
    pct(judged.length - regrets.length, judged.length).padStart(7),
    `${signed(mean)} ±${half.toFixed(4)}`.padStart(17),
    (hard.length === 0 ? "n/a" : pct(hard.filter((j) => j.hardMatch).length, hard.length)).padStart(7),
  ].join(" ");
}

interface Scored {
  board: FitBoard;
  before: Judged;
  after: Judged;
}

function change(rows: readonly Scored[]): string {
  const diffs = rows.flatMap(({ before, after }) => (before.regret === null || after.regret === null ? [] : before.regret - after.regret));
  const { mean, half } = meanCi(diffs);
  return `regret cut ${signed(mean)} ±${half.toFixed(4)} TD a decision over ${String(diffs.length)} boards, ${String(rows.filter((r) => r.before.regret !== r.after.regret).length)} changed`;
}

function report(rows: readonly Scored[]): string[] {
  const out = [`${"boards".padEnd(22)}     n   agree unknown    regret (TD)  hard`];
  for (const half of ["tune", "held-out"] as const) {
    const halved = rows.filter((r) => halfOf(r.board.seed) === half);
    out.push(summary(`${half} before`, halved.map((r) => r.before)), summary(`${half} after`, halved.map((r) => r.after)));
    for (const type of [...new Set(halved.map((r) => r.board.gameType))].sort())
      out.push(`  ${type.padEnd(12)} ${change(halved.filter((r) => r.board.gameType === type))}`);
    out.push(`  ${"all".padEnd(12)} ${change(halved)}`);
  }
  return out;
}

const fitOn = (boards: readonly FitBoard[], theta: Theta, lambda: number) => {
  const terms = termsOf(boards, scope);
  return fitStep({ terms, temperature: fitTemperature(terms), lambda, theta });
};

function predictedRegret(boards: readonly FitBoard[], step: readonly number[]): number {
  return meanCi(boards.flatMap((b) => judge(b, pickAt(b, step)).regret ?? [])).mean;
}

function chooseLambda(tune: readonly FitBoard[], theta: Theta): number {
  const inner = tune.filter((b) => Math.floor(b.seed / 8) % 2 === 0);
  const outer = tune.filter((b) => Math.floor(b.seed / 8) % 2 === 1);
  let best = { lambda: LAMBDAS[0] ?? 0.1, regret: Infinity };
  for (const lambda of LAMBDAS) {
    const regret = predictedRegret(outer, fitOn(inner, theta, lambda));
    console.log(`lambda ${String(lambda)}: inner-fold regret ${regret.toFixed(4)}`);
    if (regret < best.regret - 1e-6) best = { lambda, regret };
  }
  return best.lambda;
}

const boards = await readFitBoards(positionals);
const theta = readTheta(values.weights);
const tune = boards.filter((b) => halfOf(b.seed) === "tune");
const lambda = values.lambda ? Number(values.lambda) : chooseLambda(tune, theta);
const terms = termsOf(tune, scope);
const temperature = fitTemperature(terms);
const step = fitStep({ terms, temperature, lambda, theta });
const none = theta.map(() => 0);
const scored = boards.map((board) => ({ board, before: judge(board, pickAt(board, none)), after: judge(board, pickAt(board, step)) }));
console.log(`${String(boards.length)} boards, ${String(terms.length)} tune pairs, temperature ${temperature.toFixed(2)}, lambda ${String(lambda)}`);
console.log(report(scored).join("\n"));
const next = theta.map((v, j) => v + (step[j] ?? 0));
const moved = FREE_WEIGHTS.map((name, j) => ({ name, factor: Math.exp(next[j] ?? 0) })).sort((a, b) => Math.abs(Math.log(b.factor)) - Math.abs(Math.log(a.factor)));
console.log(`moved most: ${moved.slice(0, 15).map((m) => `${m.name} x${m.factor.toFixed(2)}`).join(", ")}`);
writeFileSync(values.out, thetaFile(next));
console.log(`weights written to ${values.out}; "after" is the linear prediction until the next sense pass prices it`);
