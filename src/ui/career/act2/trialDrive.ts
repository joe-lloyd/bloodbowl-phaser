import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { practice } from "./practice";
import type { StoryDrive } from "./stories";
import { afterTrial, beforeTrial, signTam, tam, trialists, trialTurns } from "./trial";

function trialDrive(run: Career, two: ActTwo, call: number) {
  const { captain, partner } = trialists(two);
  const side = [captain, partner, tam].filter(player => player !== undefined);
  const lead = call === 1 && captain ? captain : tam;
  const drive = practice(run, { ...two, club: side }, { lead, turns: trialTurns });
  return {
    ...drive, task: "Tam’s trial · " + lead.name + " has the ball. Three turns to score.",
    call: lead.cast === "ash" ? "On my shoulder, kid. Watch the boot." : undefined,
  };
}

export const trial: StoryDrive = { before: beforeTrial, after: afterTrial, drive: trialDrive, settle: signTam };
