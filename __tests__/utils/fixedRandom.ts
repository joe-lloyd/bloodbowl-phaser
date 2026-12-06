import { type IRNGService } from "../../src/services/rng/RNGService";

export const fixedRandom = (roll: number): IRNGService => ({
  rollDie: () => roll,
  rollMultipleDice: (count) => Array.from({ length: count }, () => roll),
  getSeed: () => 0,
  getInitialSeed: () => 0,
  captureState: () => ({ version: 1, initialSeed: 0, currentSeed: 0 }),
  restoreState: () => undefined,
});
