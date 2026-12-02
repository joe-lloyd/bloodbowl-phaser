import type { IRNGService, RNGState } from "./RNGService";

export type DiceMode = "plain" | "synced";

const UNLABELLED = "unlabelled";

function unitHash(text: string): number {
  let h = 0x81_1c_9d_c5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.codePointAt(i) ?? 0;
    h = Math.imul(h, 0x01_00_01_93);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85_eb_ca_6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2_b2_ae_35);
  h ^= h >>> 16;
  return (h >>> 0) / 4_294_967_296;
}

export class SyncedDice implements IRNGService {
  private seed: number;
  private initialSeed: number;
  private readonly rolled = new Map<string, number>();
  private readonly turnKey: () => string;

  constructor(seed: number, turnKey: () => string) {
    this.seed = seed;
    this.initialSeed = seed;
    this.turnKey = turnKey;
  }

  public rollDie(sides: number, label = UNLABELLED): number {
    const [roll] = this.rollMultipleDice(1, sides, label);
    if (roll === undefined) throw new Error("Dice roll returned no result");
    return roll;
  }

  public rollMultipleDice(
    count: number,
    sides: number,
    label = UNLABELLED
  ): number[] {
    const key = `${String(this.seed)}|${this.turnKey()}|${label}`;
    const index = this.rolled.get(key) ?? 0;
    this.rolled.set(key, index + 1);
    return Array.from(
      { length: count },
      (_, die) =>
        1 +
        Math.floor(
          unitHash(`${key}|${String(index)}|${String(die)}`) * sides
        )
    );
  }

  public getSeed(): number {
    return this.seed;
  }

  public getInitialSeed(): number {
    return this.initialSeed;
  }

  public captureState(): RNGState {
    return {
      version: 1,
      initialSeed: this.initialSeed,
      currentSeed: this.seed,
    };
  }

  public restoreState(state: RNGState): void {
    if (!Number.isFinite(state.currentSeed))
      throw new TypeError("unsupported-or-invalid-rng-state");
    this.initialSeed = state.initialSeed;
    this.seed = state.currentSeed;
    this.rolled.clear();
  }
}
