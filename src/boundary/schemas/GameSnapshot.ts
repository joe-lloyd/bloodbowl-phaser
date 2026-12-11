import { z } from "zod";
import { gamePhaseSchema } from "./GamePhase";
import { subPhaseSchema } from "./SubPhase";
import { turnSnapshotSchema } from "./TurnSnapshot";
import { weatherSchema } from "./Weather";
import { matchTypeSchema, venueSchema } from "./GameType";
import { actionTypeSchema } from "./ActionType";
import { blockReplacementSchema } from "./BlockReplacement";
import { setupStateSchema } from "./SetupState";
import { matchResultSchema } from "./MatchResult";
import { teamSnapshotSchema } from "./TeamSnapshot";
import { driveEffectsSchema } from "./DriveEffects";
import { turnUsageSchema } from "./TurnUsage";
import { inducementsMatchStateSchema } from "./InducementsMatchState";
import { pregameInducementsStateSchema } from "./PregameInducementsState";
import { matchInducementsStateSchema } from "./MatchInducementsState";
import { kickRecordSchema, kickResolutionSchema } from "./KickRecord";
import { turnManagerStateSchema } from "./TurnManagerState";
import type { GameSnapshot } from "../../headless/serialization";

const ballPositionSchema = z.looseObject({
  x: z.number(),
  y: z.number(),
});

const razzleDazzleSchema = z.looseObject({
  actions: actionTypeSchema.array(),
  awaitingSecond: z.union([z.literal(false), z.literal(true)]).exactOptional(),
  movementBefore: z.number().exactOptional(),
});

const activePlayerSchema = z.looseObject({
  id: z.string(),
  action: z.union([z.null(), actionTypeSchema]),
  blockReplacement: blockReplacementSchema.exactOptional(),
  blockReplacementUsed: z
    .union([z.literal(false), z.literal(true)])
    .exactOptional(),
  blitzBlockUsed: z.boolean().exactOptional(),
  committed: z.union([z.literal(false), z.literal(true)]).exactOptional(),
  forcedBlock: z.literal(true).exactOptional(),
  activationRollStarted: z.literal(true).exactOptional(),
  squigRageSettled: z.literal(true).exactOptional(),
  bloodlustUnsated: z
    .union([z.literal(false), z.literal(true)])
    .exactOptional(),
  grudgeMatch: z.union([z.literal(false), z.literal(true)]).exactOptional(),
  against: z.string().exactOptional(),
  teamMateMode: z.union([z.literal("throw"), z.literal("kick")]).exactOptional(),
  droppedBall: z.union([z.literal(0), z.literal(1)]).exactOptional(),
  razzleDazzle: razzleDazzleSchema.exactOptional(),
  stalling: z.union([z.literal(false), z.literal(true)]).exactOptional(),
});

const leaderRerollsSchema = z.looseObject({
  half: z.union([z.literal("h1"), z.literal("h2")]),
  teamIds: z.string().array(),
});

export const gameSnapshotSchema: z.ZodType<GameSnapshot> = z.looseObject({
  phase: gamePhaseSchema,
  subPhase: z.union([z.null(), subPhaseSchema]),
  activeTeamId: z.union([z.null(), z.string()]),
  turn: turnSnapshotSchema,
  score: z.record(z.string(), z.number()),
  points: z.record(z.string(), z.number()).exactOptional(),
  knockout: z.union([z.literal(false), z.literal(true)]).exactOptional(),
  paysWinnings: z.union([z.literal(false), z.literal(true)]).exactOptional(),
  competition: z.union([z.literal(false), z.literal(true)]).exactOptional(),
  gameType: matchTypeSchema.exactOptional(),
  venue: venueSchema.exactOptional(),
  weather: weatherSchema,
  ballPosition: z.union([z.null(), ballPositionSchema]),
  extraBalls: z.union([z.null(), ballPositionSchema]).array().exactOptional(),
  strayBall: z.union([z.literal(0), z.literal(1)]).exactOptional(),
  activePlayer: z.union([z.null(), activePlayerSchema]),
  setup: z.union([z.null(), setupStateSchema]).exactOptional(),
  result: matchResultSchema.exactOptional(),
  teams: teamSnapshotSchema.array(),
  driveEffects: driveEffectsSchema.exactOptional(),
  lostBall: z
    .union([z.literal("conch"), z.literal("beach-ball")])
    .exactOptional(),
  bribes: z.record(z.string(), z.number()).exactOptional(),
  weatherReady: z.string().array().exactOptional(),
  teamRerollsUsed: z.record(z.string(), z.number()).exactOptional(),
  leaderRerolls: leaderRerollsSchema.exactOptional(),
  veteranRerollsUsed: z.string().array().exactOptional(),
  briberyRerollsUsed: z.string().array().exactOptional(),
  stallingPlayerIds: z.string().array().exactOptional(),
  seriousKnockoutIds: z.string().array().exactOptional(),
  turnUsage: turnUsageSchema.exactOptional(),
  raisedDead: z.record(z.string(), z.string()).exactOptional(),
  fanFactors: z.record(z.string(), z.number()).exactOptional(),
  inducements: inducementsMatchStateSchema.exactOptional(),
  pregameInducements: pregameInducementsStateSchema.exactOptional(),
  matchInducements: matchInducementsStateSchema.exactOptional(),
  kick: kickRecordSchema.exactOptional(),
  kickoffResolution: kickResolutionSchema.exactOptional(),
  kickoffKickResolved: z
    .looseObject({
      isTeam1Kicking: z.boolean(),
    })
    .exactOptional(),
  turnManager: turnManagerStateSchema.exactOptional(),
});
