import type { KickRecord } from "../game/kickoff/kickRecord";
import type { ActionType } from "./events";
import type { Weather } from "../game/rules/weather";
import type { LostBall } from "../game/kickoff/ballConditions";
import type { ActiveFormat } from "../game/variants/activeMatch";
import type { TurnSpend } from "../game/rules/turnSpend";
import type { BallId, Balls } from "../game/rules/balls";
import type { TeamMateMode } from "../game/rules/throwTeammate";
export const SubPhase = {
  INTRO: "INTRO",
  WEATHER: "WEATHER",
  COIN_FLIP: "COIN_FLIP",
  SETUP_KICKING: "SETUP_KICKING",
  SETUP_RECEIVING: "SETUP_RECEIVING",
  SETUP_KICKOFF: "SETUP_KICKOFF",
  ROLL_KICKOFF: "ROLL_KICKOFF",
  RESOLVE_KICKOFF: "RESOLVE_KICKOFF",
  PLACE_BALL: "PLACE_BALL",
  TURN_RECEIVING: "TURN_RECEIVING",
  TURN_KICKING: "TURN_KICKING",
  SCORING: "SCORING",
  RECOVER_KO: "RECOVER_KO",
  SECRET_WEAPONS: "SECRET_WEAPONS",
} as const;
export type SubPhase = (typeof SubPhase)[keyof typeof SubPhase];

export const GamePhase = {
  SANDBOX_IDLE: "SANDBOX_IDLE",
  SETUP: "SETUP",
  KICKOFF: "KICKOFF",
  PLAY: "PLAY",
  TOUCHDOWN: "TOUCHDOWN",
  HALFTIME: "HALFTIME",
  GAME_OVER: "GAME_OVER",
} as const;
export type GamePhase = (typeof GamePhase)[keyof typeof GamePhase];

export type MatchTerminationReason = "completed" | "concession" | "forfeit";

export interface MatchResult {
  reason: MatchTerminationReason;

  concedingTeamId?: string;

  penalties?: Record<string, number>;
}

export interface TurnData {
  teamId: string;
  turnNumber: number;
  isHalf2: boolean;

  extraTime?: boolean;
  activatedPlayerIds: Set<string>;
  spend: TurnSpend;

  hasThrownTeamMate: boolean;
  hasKickedTeamMate: boolean;
  hasThrownBomb: boolean;
  hasPunted?: boolean;
  hasSecuredBall?: boolean;
  endsAfterActivation?: true;
  scoringTeamIds?: string[];
  movementUsed: Map<string, number>;
}

export type TurnState = TurnData;

export interface TurnUsage {
  turn: string;

  teams: string[];

  once: string[];

  uses: Record<string, number>;
}

export interface GameState {
  pregameInducements?: import("./Inducements").PregameInducementsState;
  phase: GamePhase;
  subPhase?: SubPhase;
  activeTeamId: string | null;
  turn: TurnData;
  score: Record<string, number>;
  points?: Record<string, number>;

  knockout?: boolean;

  paysWinnings?: boolean;

  competition?: boolean;

  gameType?: ActiveFormat["gameType"];

  venue?: ActiveFormat["venue"];
  weather: Weather;
  balls: Balls;
  activePlayer: {
    id: string;
    action: ActionType | null;

    blockReplacement?: BlockReplacement;

    blockReplacementUsed?: boolean;

    blitzBlockUsed?: boolean;

    committed?: boolean;

    forcedBlock?: true;
    activationRollStarted?: true;
    squigRageSettled?: true;

    bloodlustUnsated?: boolean;

    grudgeMatch?: boolean;

    against?: string;

    teamMateMode?: TeamMateMode;

    droppedBall?: BallId;

    razzleDazzle?: {
      actions: ActionType[];
      awaitingSecond?: boolean;
      movementBefore?: number;
    };

    stalling?: boolean;
  } | null;

  stallingPlayerIds?: string[];

  seriousKnockoutIds?: string[];

  driveEffects?: import("../game/kickoff/driveEffects").DriveEffects;

  lostBall?: LostBall;

  bribes?: Record<string, number>;

  weatherReady?: string[];

  forecast?: Weather;

  teamRerollsUsed?: Record<string, number>;

  leaderRerolls?: { half: "h1" | "h2"; teamIds: string[] };

  veteranRerollsUsed?: string[];

  briberyRerollsUsed?: string[];

  turnUsage?: TurnUsage;

  raisedDead?: Record<string, string>;

  fanFactors?: Record<string, number>;

  setup?: import("./SetupTypes").SetupState;

  inducements?: import("./Inducements").InducementsMatchState;

  matchInducements?: import("../game/inducements/matchInducements").MatchInducementsState;

  result?: MatchResult;

  kick?: KickRecord;
}
import { type BlockReplacement } from "./BlockReplacement";
