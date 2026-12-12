import { parseMatchSave } from "../../../src/boundary/matchSave";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { readBoard } from "../../../src/simulation/ai/board";
import { plannerWeights } from "../../../src/simulation/ai/planner";
import { shortlist } from "../../../src/simulation/ai/search";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { choiceKey, choiceOf } from "../disagreements/describe";
import { type PricedOption } from "./model";
import { FREE_WEIGHTS, scaledPlanner, type Theta } from "./weights";

const LOG_STEP = Math.log(1.1);
const EVERY_OPTION = 999;
const TOP = 12;

export interface Pricing {
  save: string;
  us: string;
  theta: Theta;
  keep: readonly string[];
}

export type Sensitivity = "rows" | "picks";

type Prices = ReadonlyMap<string, number>;

async function pricerOf({ save, us }: Pick<Pricing, "save" | "us">): Promise<(theta: Theta) => Prices> {
  const game = new HeadlessGame({ matchSave: parseMatchSave(save), lazySnapshots: true });
  const point = await enumerateDecision(game, null);
  const board = readBoard(game, us);
  return (theta) => {
    const prices = new Map<string, number>();
    const options = shortlist({ game, point }, plannerWeights({ game, point }, scaledPlanner(theta)), EVERY_OPTION);
    for (const { activation } of options) {
      const key = choiceKey(choiceOf(board, activation));
      if (!prices.has(key)) prices.set(key, activation.value);
    }
    return prices;
  };
}

function keysOf(base: Prices, keep: readonly string[]): string[] {
  const top = [...base.keys()].slice(0, TOP);
  return [...top, ...keep.filter((key) => !top.includes(key))];
}

const nudged = (theta: Theta, j: number): Theta => theta.map((v, i) => (i === j ? v + LOG_STEP : v));

export async function priceBoard(pricing: Pricing, sensitivity: Sensitivity): Promise<PricedOption[]> {
  const price = await pricerOf(pricing);
  const base = price(pricing.theta);
  const keys = keysOf(base, pricing.keep);
  const moved = sensitivity === "rows" ? FREE_WEIGHTS.map((_, j) => price(nudged(pricing.theta, j))) : [];
  return keys.map((key) => {
    const value = base.get(key) ?? 0;
    return { key, value, sens: moved.map((prices) => ((prices.get(key) ?? 0) - value) / LOG_STEP) };
  });
}
