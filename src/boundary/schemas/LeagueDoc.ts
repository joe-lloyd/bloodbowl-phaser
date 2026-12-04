import { z } from "zod";
import { leaguePointsSchema } from "./LeaguePoints";
import { competitionBaseSchema } from "./CompetitionBase";
import type { LeagueDoc } from "../../competition/types";

const offSeasonSchema = z.object({
  redrafted: z.string().array(),
  deadline: z.number().exactOptional(),
  dropped: z.string().array().exactOptional(),
});

export const leagueDocSchema: z.ZodType<LeagueDoc> = z.intersection(
  competitionBaseSchema,
  z.looseObject({
    type: z.literal("league"),
    points: leaguePointsSchema,
    season: z.number().int().positive().exactOptional(),
    previousSeasonId: z.string().exactOptional(),
    nextSeasonId: z.string().exactOptional(),
    redraftBase: z.number().int().positive().exactOptional(),
    playOffsId: z.string().exactOptional(),
    offSeason: offSeasonSchema.exactOptional(),
  })
);
