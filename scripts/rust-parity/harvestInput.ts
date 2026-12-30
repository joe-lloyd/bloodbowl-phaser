import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { desperateMeasureSchema } from "../../src/boundary/schemas/DesperateMeasure";
import { gamePhaseSchema } from "../../src/boundary/schemas/GamePhase";
import { matchTypeSchema, venueSchema } from "../../src/boundary/schemas/GameType";
import { playerConditionSchema } from "../../src/boundary/schemas/PlayerCondition";
import { playerStatusSchema } from "../../src/boundary/schemas/PlayerStatus";
import { rosterNameSchema } from "../../src/boundary/schemas/RosterName";
import { skillTypeSchema } from "../../src/boundary/schemas/SkillType";
import { subPhaseSchema } from "../../src/boundary/schemas/SubPhase";
import { teamSchema } from "../../src/boundary/schemas/Team";
import { weatherSchema } from "../../src/boundary/schemas/Weather";
import type { Entry, Start } from "./recorder";

const positionSchema = z.looseObject({ x: z.number(), y: z.number() });
const textSchema = z.string();
const numberSchema = z.number();
const optionalNumberSchema = numberSchema.exactOptional();
const placementParameterSchema = z.union([textSchema, numberSchema]);
const placementSkillObjectSchema = z.looseObject({ type: skillTypeSchema, parameter: placementParameterSchema });
const placementSkillSchema = z.union([
  skillTypeSchema,
  placementSkillObjectSchema,
]);
const partialPlayerStatsSchema = z.looseObject({
  MA: optionalNumberSchema,
  ST: optionalNumberSchema,
  AG: optionalNumberSchema,
  PA: optionalNumberSchema,
  AV: optionalNumberSchema,
});
const placementSkillsSchema = placementSkillSchema.array().exactOptional();
const placementConditionsSchema = playerConditionSchema.array().exactOptional();
const optionalTrueSchema = z.literal(true).exactOptional();
const placementSchema = z.looseObject({
  playerIndex: numberSchema,
  x: numberSchema,
  y: numberSchema,
  status: playerStatusSchema.exactOptional(),
  skills: placementSkillsSchema,
  stats: partialPlayerStatsSchema.exactOptional(),
  conditions: placementConditionsSchema,
  veteran: optionalTrueSchema,
  teamCaptain: optionalTrueSchema,
  hasBall: optionalTrueSchema,
});
const optionalTextSchema = textSchema.exactOptional();
const optionalPlacementSchema = placementSchema.array();
const optionalWeatherSchema = weatherSchema.exactOptional();
const teamRerollsSchema = z.looseObject({ team1: optionalNumberSchema, team2: optionalNumberSchema }).exactOptional();
const measureListSchema = desperateMeasureSchema.array().exactOptional();
const measuresSchema = z.looseObject({ team1: measureListSchema, team2: measureListSchema }).exactOptional();
const bribesSchema = z.looseObject({ team1: optionalNumberSchema, team2: optionalNumberSchema }).exactOptional();
const scenarioSchema = z.looseObject({
  id: textSchema,
  name: textSchema,
  description: textSchema,
  setup: z.looseObject({
    team1Placements: optionalPlacementSchema,
    team2Placements: optionalPlacementSchema,
    ballPosition: positionSchema.exactOptional(),
    activeTeam: z.enum(["team1", "team2"]),
    turn: optionalNumberSchema,
    phase: gamePhaseSchema,
    subPhase: subPhaseSchema,
    team1Roster: rosterNameSchema.exactOptional(),
    team2Roster: rosterNameSchema.exactOptional(),
    weather: optionalWeatherSchema,
    teamRerolls: teamRerollsSchema,
    measures: measuresSchema,
    bribes: bribesSchema,
  }),
  seed: optionalNumberSchema,
  expectedOutcome: optionalTextSchema,
});
const startSchema: z.ZodType<Start> = z.looseObject({
  teams: teamSchema.array(),
  seed: numberSchema,
  startingPhase: gamePhaseSchema,
  startingSubPhase: subPhaseSchema.exactOptional(),
  gameType: matchTypeSchema.exactOptional(),
  venue: venueSchema.exactOptional(),
  scenario: scenarioSchema.exactOptional(),
  weather: optionalWeatherSchema,
  forecast: optionalWeatherSchema,
  knockout: z.boolean().exactOptional(),
  paysWinnings: z.boolean().exactOptional(),
  competition: z.boolean().exactOptional(),
  pregameInducements: z.boolean().exactOptional(),
  progressionEnabled: z.boolean().exactOptional(),
});

const entrySchema: z.ZodType<Entry> = z.looseObject({
  do: z.enum(["begin", "hold", "rehearse", "dice", "reload", "load", "resync", "spp", "formation", "path", "legal", "summary"]).exactOptional(),
  c: z.unknown(),
});
const startLineSchema = z.looseObject({ start: startSchema });

export function parseHarvestStart(value: unknown): Start {
  return startSchema.parse(value);
}

export function harvestStart(text: string): Start {
  return parseHarvestStart(parseJson(text, startLineSchema).start);
}

export function harvestEntry(text: string): Entry {
  return parseJson(text, entrySchema);
}
