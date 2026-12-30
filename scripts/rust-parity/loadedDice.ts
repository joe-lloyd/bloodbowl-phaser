import type { HeadlessGame } from "../../src/headless/HeadlessGame";

export type Roll = readonly [sides: number, value: number];

const STEP = 0x6d2b79f5;
const MOST_TRIES = 40_000_000;
const RANGE = 4_294_967_296;

function dieAt(seed: number, sides: number): number {
  let t = seed | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return Math.floor((((t ^ (t >>> 14)) >>> 0) / RANGE) * sides) + 1;
}

function rolls(seed: number, wanted: readonly Roll[]): boolean {
  let state = seed;
  return wanted.every(([sides, value]) => {
    state += STEP;
    return dieAt(state, sides) === value;
  });
}

function within(wanted: readonly Roll[]): readonly Roll[] {
  let odds = 1;
  const kept = wanted.findIndex(([sides]) => {
    odds *= sides;
    return odds > MOST_TRIES / 4;
  });
  return kept === -1 ? wanted : wanted.slice(0, kept);
}

export function seedFor(wanted: readonly Roll[], from: number): number | null {
  const possible = within(wanted.filter(([sides, value]) => value >= 1 && value <= sides));
  for (let seed = from; seed < from + MOST_TRIES; seed++) if (rolls(seed, possible)) return seed;
  return null;
}

export function loadDice(game: HeadlessGame, wanted: readonly Roll[]): number | null {
  const { currentSeed } = game.ctx.rng.captureState();
  if (wanted.length === 0 || rolls(currentSeed, wanted)) return null;
  return seedFor(wanted, currentSeed % RANGE);
}
