import type { Board } from "../../src/simulation/ai/board";
import { driveOverScore, handOverScore } from "../../src/simulation/ai/evaluate";
export const judgeWith = (_judge: any): { handOver: (b: Board) => number | null; driveOver: any } => ({ handOver: handOverScore, driveOver: driveOverScore });
