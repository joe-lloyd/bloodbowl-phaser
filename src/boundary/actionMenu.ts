import { z } from "zod";
import { noActionAvailability } from "../game/rules/actionAvailability";
import { BLOCK_REPLACEMENTS } from "../types/BlockReplacement";
import type { ActionMenu } from "../services/actionMenu";
import { parseJson } from "./json";

const button = z.enum([
  "move", "block", "multipleBlock", "jump", "blitz", "pass", "punt", "handoff", "foul",
  "standUp", "secureBall", "gaze", "throwTeammate", "kickTeammate", "throwBomb", "ballAndChain",
]);
const replacements = z.array(z.enum(BLOCK_REPLACEMENTS));
const target = z.enum(["open", "spent", "out-of-reach"]);
const rival = z.object({ teamId: z.string(), name: z.string(), blitz: target, foul: target });
const menu = z.object({
  enabled: z.array(button),
  direct: replacements,
  blitz: replacements,
  rivals: z.array(rival),
});

export function readActionMenu(encoded: string | undefined): ActionMenu {
  const availability = noActionAvailability();
  if (encoded === undefined) return { availability, rivals: [] };
  const { enabled, direct, blitz, rivals } = parseJson(encoded, menu);
  for (const key of enabled) availability[key] = true;
  for (const key of direct) availability[key] = true;
  availability.directBlockReplacements = direct;
  availability.blitzBlockReplacements = blitz;
  return { availability, rivals };
}
