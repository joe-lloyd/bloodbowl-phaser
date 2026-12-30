import type { GameType } from "../../../src/game/variants/gameTypes";
import { RosterName } from "../../../src/types/Team";

export interface Fixture {
  seed: number;
  rosters: [RosterName, RosterName];
  gameType: GameType;
}

export interface CellPlan {
  name: string;
  compareRust?: boolean;
  samples: number;
  declarations: number;
  fixtures: Fixture[];
}

export type DecisionKind = "declaration" | "answer";

export interface RustTiming {
  hardMs: number;
  standardMs: number;
}

export interface DecisionRow {
  cell: string;
  game: number;
  seed: number;
  gameType: GameType;
  rosters: [RosterName, RosterName];
  kind: DecisionKind;
  ms: number;
  rust?: RustTiming;
  cut: boolean;
  rounds: number;
  firstRoundSeeds: number;
  firstRoundOptions: number;
  firstRoundScored: number;
  skipped: number;
  lateReplies: number;
  endedAt: number;
}

export interface DeviceInfo {
  hardwareConcurrency: number;
  userAgent: string;
  visibility: DocumentVisibilityState;
}

export interface CellProgress {
  rows: DecisionRow[];
  done: boolean;
  error: string | null;
  workersStarted: number;
  games: number;
  visibility: DocumentVisibilityState;
}

export interface CoachDevice {
  info(): DeviceInfo;
  start(cell: CellPlan): void;
  take(): CellProgress;
}

declare global {
  var __coachDevice: CoachDevice | undefined;
}

const pair = (
  seed: number,
  gameType: GameType,
  rosters: [RosterName, RosterName]
): Fixture => ({ seed, gameType, rosters });

export const NORMAL_FIXTURES: Fixture[] = [
  pair(7_100_001, "sevens", [RosterName.HUMAN, RosterName.ORC]),
  pair(7_100_002, "street-bowl", [RosterName.SKAVEN, RosterName.DWARF]),
  pair(7_100_003, "gutter-bowl", [RosterName.WOOD_ELF, RosterName.CHAOS_CHOSEN]),
  pair(7_100_004, "beach-bowl", [RosterName.LIZARDMEN, RosterName.NORSE]),
  pair(7_100_005, "sevens", [RosterName.DARK_ELF, RosterName.NURGLE]),
  pair(7_100_006, "street-bowl", [RosterName.HALFLING, RosterName.AMAZON]),
  pair(7_100_007, "gutter-bowl", [RosterName.GOBLIN, RosterName.HIGH_ELF]),
  pair(7_100_008, "beach-bowl", [RosterName.UNDERWORLD_DENIZENS, RosterName.TOMB_KINGS]),
];

export const VAMPIRE_FIXTURES: Fixture[] = [
  pair(7_200_001, "sevens", [RosterName.BLACK_ORC, RosterName.VAMPIRE]),
];
