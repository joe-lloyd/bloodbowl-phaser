import type { GameType } from "../../../src/game/variants/gameTypes";
import type { Tuning } from "../../../src/simulation/ai/search";
import { DEFAULT_WEIGHTS, GAME_TYPE_WEIGHTS, type Weights, weightBounds } from "../../../src/simulation/ai/weights";
import { createCoachRng } from "../../../src/simulation/rng";

export const shipped = (type: GameType): Weights => ({ ...DEFAULT_WEIGHTS, ...GAME_TYPE_WEIGHTS[type] });
export const only = (weights: Weights): Tuning => ({ weights, rosters: {}, gameTypes: {} });

const NAMES = Object.keys(DEFAULT_WEIGHTS) as (keyof Weights)[];
type Change = (w: Record<keyof Weights, number>) => void;
const times = (names: (keyof Weights)[], by: number): Change => (w) => { for (const n of names) w[n] *= by; };
const noise = (seed: number, size: number): Change => (w) => {
  const rng = createCoachRng(seed);
  for (const n of NAMES) {
    const up = rng.next() < 0.5;
    if (n === "touchdown") continue;
    const [low, high] = weightBounds(n);
    w[n] = Math.min(high, Math.max(low, w[n] * Math.exp(up ? size : -size)));
  }
};
const RISK: (keyof Weights)[] = ["turnoverBase", "turnoverPerPlayer", "turnoverMarker", "ballLoss", "turnoverRate"];
const CHANGES: Record<string, Change> = {
  same: () => undefined,
  bold: times(RISK, 0.2),
  timid: times(RISK, 4),
  nocage: times(["cageCorner", "cageKeep", "carrierMarked", "carrierThreat", "screen"], 0.1),
  brawl: times(["knockdown", "chase", "casualtyHit", "carrierKnockdown", "markCarrier"], 4),
  slow: times(["advance", "receiver", "pickup", "deep"], 0.2),
  noise2: noise(14, 0.2),
  noise4: noise(11, 0.4),
  noise7: noise(12, 0.7),
  noise10: noise(13, 1),
};
export const SETS = Object.keys(CHANGES);
export function setOf(name: string, type: GameType): Tuning {
  const w: Record<keyof Weights, number> = { ...shipped(type) };
  CHANGES[name]?.(w);
  return only(w);
}
