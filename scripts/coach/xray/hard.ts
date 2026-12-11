import { enumerateDecision } from "../../../src/simulation/candidates";
import {
  type Board,
  type Square,
  readBoard,
} from "../../../src/simulation/ai/board";
import { noteFor } from "../../../src/simulation/ai/planner";
import {
  BUDGETS,
  sampleSeed,
  scorePlayout,
  shortlist,
} from "../../../src/simulation/ai/search";
import {
  type Feature,
  FEATURES,
  driveOverScore,
  features,
  handOverScore,
} from "../../../src/simulation/ai/evaluate";
import { HAND_OVER_WEIGHTS } from "../../../src/simulation/ai/evaluationWeights";
import { DEFAULT_WEIGHTS } from "../../../src/simulation/ai/weights";
import { type Position, planKey } from "./pricing";

const SEED = 1;

interface HardRow {
  key: string;
  text: string;
  to: Square | null;
  mean: number;
  scores: number[];
  cut: number;
  parts: Partial<Record<Feature, number>>;
}

function recorder() {
  const seen: Record<Feature, number>[] = [];
  const keep = (board: Board, value: number | null) => {
    if (value !== null) seen.push(features(board));
    return value;
  };
  return {
    seen,
    cut: {
      handOver: (board: Board) => keep(board, handOverScore(board)),
      driveOver: (
        board: Board,
        receiver: Parameters<typeof driveOverScore>[1]
      ) => keep(board, driveOverScore(board, receiver)),
    },
  };
}

function meanParts(seen: readonly Record<Feature, number>[]) {
  const parts: Partial<Record<Feature, number>> = {};
  for (const name of FEATURES) {
    const total = seen.reduce(
      (sum, f) => sum + f[name] * HAND_OVER_WEIGHTS[name],
      0
    );
    if (seen.length > 0 && Math.abs(total) > 1e-9)
      parts[name] = total / seen.length;
  }
  return parts;
}

export async function hardResults(
  pos: Position,
  samples: number
): Promise<HardRow[] | null> {
  if (handOverScore(readBoard(pos.game, pos.teamId)) === null) return null;
  const point = await enumerateDecision(pos.game, null);
  const options = shortlist(
    { game: pos.game, point },
    pos.w,
    BUDGETS.hard.options
  );
  if (options.length < 2) return null;
  const root = { save: pos.game.matchSave(), since: [] };
  const out: HardRow[] = [];
  for (const { index, activation } of options) {
    const { seen, cut } = recorder();
    const scores: number[] = [];
    for (let sample = 0; sample < samples; sample++)
      scores.push(
        await scorePlayout({
          root,
          us: pos.teamId,
          index,
          seed: sampleSeed(SEED, sample),
          w: DEFAULT_WEIGHTS,
          openingPlan: activation,
          cut,
        })
      );
    const intent = activation.intent;
    out.push({
      key: planKey(activation),
      text: noteFor(activation),
      to: "route" in intent && intent.route ? intent.route.to : null,
      mean: scores.reduce((sum, s) => sum + s, 0) / scores.length,
      scores,
      cut: seen.length,
      parts: meanParts(seen),
    });
  }
  return out;
}
