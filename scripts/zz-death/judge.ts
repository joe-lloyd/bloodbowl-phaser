import type { Board } from "../../src/simulation/ai/board";
import { COLUMNS, factsOf } from "./facts";
export function judgeWith(weights: Record<string, number>): { handOver: (b: Board) => number; driveOver: (b: Board) => number } {
  const w = COLUMNS.map((n) => weights[n] ?? 0); const unknown = Object.keys(weights).filter((n) => !COLUMNS.includes(n)); if (unknown.length) throw new Error(`unknown ${unknown.join()}`);
  const value = (board: Board) => { const f = factsOf(board); let sum = 0; for (let i = 0; i < w.length; i++) if (w[i]) sum += w[i]! * f[i]!; return sum; };
  return { handOver: value, driveOver: value };
}
