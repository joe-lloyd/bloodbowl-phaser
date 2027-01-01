import { z } from "zod";
import { parseJson } from "../../src/boundary/json";
import { matchSaveSchema } from "../../src/boundary/schemas/MatchSave";

const startSchema = z.looseObject({ save: matchSaveSchema });
const coachLineSchema = z.looseObject({
  c: z.unknown().optional(),
  d: z.looseObject({ team: z.string() }).optional(),
});
const handsLineSchema = z.looseObject({
  c: z.unknown().optional(),
  do: z.unknown().optional(),
});

const traceSchema = z.looseObject({ at: z.number(), save: z.unknown() });

export function readTrace(text: string) {
  return parseJson(text, traceSchema);
}

export function readProbeSave(text: string) {
  return parseJson(text, startSchema).save;
}

export function readCoachLine(text: string) {
  return parseJson(text, coachLineSchema);
}

export function readHandsLine(text: string) {
  return parseJson(text, handsLineSchema);
}
