import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { ClubTalk } from "./ClubTalk";
import type { ActTwoOuting } from "./LeagueMatch";
import { PromotionCall } from "./Promotion";
import { duePromotion } from "./promotions";
import { advance, nextStep } from "./script";
import { TrialTalk } from "./SpringTrial";
import { alfsList } from "./standIns";

interface Props {
  run: Career;
  two: ActTwo;
  checkpoint: (next: Career) => void;
  kickOff: (outing: ActTwoOuting) => void;
}

export function stepTalk({ run, two, checkpoint, kickOff }: Props) {
  const due = duePromotion(two);
  if (due) return <PromotionCall run={run} two={two} cast={due} start={promotion => { kickOff({ promotion }); }} />;
  const step = nextStep(two);
  if (step?.kind === "trial") return <TrialTalk run={run} two={two} start={trial => { kickOff({ trial }); }} />;
  if (step?.kind === "scene") return <ClubTalk run={run} two={two} scene={step.scene} finish={() => { checkpoint({ ...run, actTwo: advance(two) }); }} />;
  if (step?.kind === "fixture") return <ClubTalk run={run} two={two} scene={alfsList(two)} finishLabel="To the pitch" finish={() => { kickOff({}); }} />;
  return null;
}
