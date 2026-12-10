import type { HeadlessGame } from "../../headless/HeadlessGame";
import { type LuckTally, createLuckLedger } from "./rollLuck";

type LuckWeights = Readonly<Record<string, number>>;

const OURS: LuckWeights = {
  "Animal Savagery": 0.061,
  "Armor Check": 0.077,
  "Armour Roll": -0.022,
  "Block knock": 0.049,
  "Block skull": -0.024,
  "Bloodlust": 0.077,
  "Bone Head": 0.03,
  "Breathe Fire": 0.064,
  "Catch": 0.133,
  "Dodge": 0.149,
  "Foul Armour Roll": -0.017,
  "Hypnotic Gaze": 0.046,
  "Injury 8+": -0.042,
  "Jump": 0.148,
  "Loner": 0.037,
  "Pass": 0.454,
  "Pick-Me-Up": 0.049,
  "Pickup": 0.201,
  "Pro": 0.166,
  "Projectile Vomit": 0.086,
  "Really Stupid": 0.035,
  "Reckless Barricade": 0.142,
  "Rush": 0.161,
  "Secure the Ball": 0.011,
  "Squig Rage": 0.041,
  "Steady Footing": 0.223,
  "Take Root": 0.026,
  "Unchannelled Fury": 0.048,
};

const THEIRS: LuckWeights = {
  "Animal Savagery": -0.071,
  "Armor Check": -0.129,
  "Armour Roll": 0.025,
  "Block both down": -0.008,
  "Block knock": -0.047,
  "Block skull": 0.018,
  "Bloodlust": -0.077,
  "Bone Head": -0.035,
  "Breathe Fire": -0.046,
  "Catch": -0.15,
  "Dodge": -0.113,
  "Foul Armour Roll": 0.02,
  "Hypnotic Gaze": 0.02,
  "Injury 8+": 0.063,
  "Interception": -0.718,
  "Jump": -0.162,
  "Loner": -0.037,
  "Pick-Me-Up": -0.033,
  "Pickup": -0.173,
  "Pro": -0.198,
  "Really Stupid": -0.033,
  "Reckless Barricade": -0.154,
  "Rush": -0.193,
  "Secure the Ball": -0.144,
  "Squig Rage": -0.022,
  "Steady Footing": -0.148,
  "Unchannelled Fury": -0.036,
};

const weighted = (tally: LuckTally, ours: number) =>
  ((tally.side === ours ? OURS : THEIRS)[tally.roll] ?? 0) *
  (tally.successes - tally.chance);

export function watchLuck(game: HeadlessGame, us: string): () => number {
  const { teams } = game.ctx;
  if (teams.length !== 2) return () => 0;
  const ours = teams[0].id === us ? 0 : 1;
  const ledger = createLuckLedger(game);
  return () =>
    ledger
      .snapshot()
      .reduce((sum, tally) => sum + weighted(tally, ours), 0);
}
