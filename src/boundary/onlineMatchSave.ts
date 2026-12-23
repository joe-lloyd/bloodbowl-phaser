import { z } from "zod";
import type { MatchResume } from "../firebase/lobby";
import { isPacked, unpack } from "./packed";
import { gameSnapshotSchema } from "./schemas/GameSnapshot";
import { matchResumeSchema } from "./schemas/MatchResume";

const countSchema = z.looseObject({ applied: z.number() });
const matchSchema = z.object({ snapshot: gameSnapshotSchema, resume: matchResumeSchema });

export const appliedCommands = ({ applied, replay }: MatchResume): number => applied + (replay?.length ?? 0);

export function readSavedCount(stored: unknown): number {
  return countSchema.safeParse(stored).data?.applied ?? 0;
}

export function readMatchSave(stored: unknown) {
  if (!isPacked(stored)) throw new Error("The saved match could not be read.");
  return matchSchema.parse(unpack(stored));
}
