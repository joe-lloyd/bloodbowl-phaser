import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { tam, trialists, trialTurns, type TrialCall } from "./trial";
import { practice } from "./tryoutDrive";

export function trialDrive(run: Career, two: ActTwo, call: TrialCall) {
  const { captain, partner } = trialists(two);
  const side = [captain, partner, tam].filter(player => player !== undefined);
  const lead = call === "captain" && captain ? captain : tam;
  const drive = practice(run, { ...two, club: side }, { lead, turns: trialTurns });
  return {
    ...drive, task: "Tam’s trial · " + lead.name + " has the ball. Three turns to score.",
    call: lead.cast === "ash" ? "On my shoulder, kid. Watch the boot." : undefined,
  };
}
