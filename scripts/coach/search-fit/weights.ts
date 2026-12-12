import { readFileSync } from "node:fs";
import { z } from "zod";
import { parseJson } from "../../../src/boundary/json";
import { type MatchType } from "../../../src/game/variants/gameTypes";
import { type CreatePlannerCoachArgs } from "../../../src/simulation/ai/planner";
import { DEFAULT_WEIGHTS, GAME_TYPE_WEIGHTS, type GameTypeWeights, type Weights } from "../../../src/simulation/ai/weights";

type WeightName = keyof Weights;

const FROZEN: ReadonlySet<string> = new Set(["touchdown", "safeScore", "safeMove", "pickupMin", "sureBlock", "kickDepth"]);

const isWeightName = (name: string): name is WeightName => name in DEFAULT_WEIGHTS;

export const FREE_WEIGHTS: readonly WeightName[] = Object.keys(DEFAULT_WEIGHTS)
  .filter((name) => isWeightName(name))
  .filter((name) => DEFAULT_WEIGHTS[name] !== 0 && !FROZEN.has(name));

export type Theta = readonly number[];

export const NO_THETA: Theta = FREE_WEIGHTS.map(() => 0);

function scaled(weights: Weights, theta: Theta): Weights {
  const out: Record<WeightName, number> = { ...weights };
  for (const [j, name] of FREE_WEIGHTS.entries()) out[name] = weights[name] * Math.exp(theta[j] ?? 0);
  return out;
}

function scaledPart(weights: Partial<Weights>, theta: Theta): Partial<Weights> {
  const out: Partial<Record<WeightName, number>> = { ...weights };
  for (const [j, name] of FREE_WEIGHTS.entries()) {
    const value = weights[name];
    if (value !== undefined) out[name] = value * Math.exp(theta[j] ?? 0);
  }
  return out;
}

const isMatchType = (type: string): type is MatchType => type in GAME_TYPE_WEIGHTS;

function scaledTypes(theta: Theta): GameTypeWeights {
  const out: Partial<Record<MatchType, Partial<Weights>>> = {};
  for (const [type, weights] of Object.entries(GAME_TYPE_WEIGHTS))
    if (isMatchType(type)) out[type] = scaledPart(weights, theta);
  return out;
}

export const scaledPlanner = (theta: Theta): CreatePlannerCoachArgs => ({
  weights: scaled(DEFAULT_WEIGHTS, theta),
  gameTypes: scaledTypes(theta),
});

const thetaFileSchema = z.record(z.string(), z.number());

export function readTheta(file: string | undefined): Theta {
  if (!file) return NO_THETA;
  const stored = parseJson(readFileSync(file, "utf8"), thetaFileSchema);
  const unknown = Object.keys(stored).filter((name) => FREE_WEIGHTS.every((free) => free !== name));
  if (unknown.length > 0) throw new Error(`${file}: not free weights: ${unknown.join(", ")}`);
  return FREE_WEIGHTS.map((name) => Math.log(stored[name] ?? 1));
}

export const thetaFile = (theta: Theta): string =>
  JSON.stringify(Object.fromEntries(FREE_WEIGHTS.map((name, j) => [name, Number(Math.exp(theta[j] ?? 0).toFixed(4))])), null, 1);
