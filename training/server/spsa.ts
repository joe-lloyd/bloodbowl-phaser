import { z } from "zod";
import type { GameType } from "../../src/game/variants/gameTypes";
import {
  DEFAULT_WEIGHTS,
  weightBounds,
  type Weights,
} from "../../src/simulation/ai/weights";
import { createCoachRng } from "../../src/simulation/rng";
import {
  type Layers,
  WEIGHT_NAMES,
  type WeightName,
  type WeightStep,
} from "../boundary/schemas";

export const PERTURBATION = 0.2;

const SHARES: ReadonlySet<WeightName> = new Set([
  "safeScore",
  "safeMove",
  "sureBlock",
  "pickupMin",
]);

const TUNED: readonly WeightName[] = WEIGHT_NAMES.filter((name) => {
  const [low, high] = weightBounds(name);
  return low < high && DEFAULT_WEIGHTS[name] > 0;
});
const TUNED_NAMES: ReadonlySet<string> = new Set(TUNED);

const sign = z.union([z.literal(1), z.literal(-1)]);
export const signsSchema = z.partialRecord(z.enum(WEIGHT_NAMES), sign);
type Signs = z.infer<typeof signsSchema>;

export const unitSchema = z.object({
  unit: z.number(),
  points: z.array(z.number()),
  excluded: z.boolean(),
});
type Unit = z.infer<typeof unitSchema>;

interface Gradient {
  units: number;
  games: number;
  change: number;
  error: number;
}

const clamp = (name: WeightName, value: number) => {
  const [low, high] = weightBounds(name);
  return Math.min(high, Math.max(low, value));
};

const toUnit = (name: WeightName, value: number) =>
  Math.log(SHARES.has(name) ? value / (1 - value) : value);

function fromUnit(name: WeightName, unit: number): number {
  const value = SHARES.has(name) ? 1 / (1 + Math.exp(-unit)) : Math.exp(unit);
  return clamp(name, Number(clamp(name, value).toPrecision(3)));
}

export function drawSigns(seed: number): Signs {
  const rng = createCoachRng(seed);
  return Object.fromEntries(
    TUNED.map((name) => [name, rng.next() < 0.5 ? 1 : -1])
  );
}

const baseOf = (layers: Layers): Weights => ({
  ...DEFAULT_WEIGHTS,
  ...layers.weights,
});

const valuesFor = (layers: Layers, gameType: GameType): Weights => ({
  ...baseOf(layers),
  ...layers.gameTypes[gameType],
});

export const unitsOf = (layers: Layers, gameType: GameType): number[] => {
  const values = valuesFor(layers, gameType);
  return TUNED.map((name) => toUnit(name, values[name]));
};

type Steps = Partial<Record<WeightName, number>>;

export const along = (signs: Signs, by: number): Steps =>
  Object.fromEntries(TUNED.map((name) => [name, by * (signs[name] ?? 0)]));

export const stepsOf = (units: readonly number[]): Steps =>
  Object.fromEntries(TUNED.map((name, i) => [name, units[i] ?? 0]));

interface Move {
  gameType: GameType;
  steps: Steps;
}

export function moved(layers: Layers, { gameType, steps }: Move): Layers {
  const base = baseOf(layers);
  const center = valuesFor(layers, gameType);
  const untuned = Object.entries(layers.gameTypes[gameType] ?? {}).filter(
    ([name]) => !TUNED_NAMES.has(name)
  );
  const stepped = TUNED.map((name) => {
    const unit = toUnit(name, center[name]) + (steps[name] ?? 0);
    return [name, fromUnit(name, unit)] as const;
  }).filter(([name, value]) => value !== base[name]);
  const values = Object.fromEntries([...untuned, ...stepped]);
  return { ...layers, gameTypes: { ...layers.gameTypes, [gameType]: values } };
}

export function changesOf(
  before: Layers,
  after: Layers,
  gameType: GameType
): WeightStep[] {
  const from = valuesFor(before, gameType);
  const to = valuesFor(after, gameType);
  return TUNED.filter((name) => from[name] !== to[name]).map((name) => ({
    gameType,
    weight: name,
    from: from[name],
    to: to[name],
  }));
}

const share = (points: readonly number[]) =>
  points.length === 0
    ? 0
    : (2 * points.reduce((sum, p) => sum + p, 0)) / points.length - 1;

export function gradientOf(units: readonly Unit[]): Gradient {
  const kept = units.filter((unit) => !unit.excluded);
  const diffs = kept.map((unit) => share(unit.points));
  const n = diffs.length;
  const games = kept.reduce((sum, unit) => sum + unit.points.length, 0);
  const change = n === 0 ? 0 : diffs.reduce((sum, d) => sum + d, 0) / n;
  const spread =
    n < 2 ? 0 : diffs.reduce((sum, d) => sum + (d - change) ** 2, 0) / (n - 1);
  return { units: n, games, change, error: Math.sqrt(spread / Math.max(n, 1)) };
}
