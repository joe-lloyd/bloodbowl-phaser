import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { ChoiceTalk } from "./ChoiceTalk";
import { ClubTalk } from "./ClubTalk";
import { LockDay } from "./LockDay";
import type { ActTwoOuting } from "./LeagueMatch";
import { PromotionCall } from "./Promotion";
import { duePromotion } from "./promotions";
import { advance, nextStep } from "./script";
import { alfsList } from "./standIns";
import { Wages } from "./Wages";
import { StoryTalk } from "./Story";

interface Props {
  run: Career;
  two: ActTwo;
  checkpoint: (next: Career) => void;
  kickOff: (outing: ActTwoOuting) => void;
}

function clubTalk({ run, two, checkpoint, kickOff }: Props) {
  const step = nextStep(two);
  if (step?.kind === "scene") return <ClubTalk run={run} two={two} scene={step.scene(two)} finish={() => { checkpoint({ ...run, actTwo: advance(step.then?.(two) ?? two) }); }} />;
  if (step?.kind === "fixture") return <ClubTalk run={run} two={two} scene={alfsList(two)} finishLabel="To the pitch" finish={() => { kickOff({}); }} />;
  return null;
}

export function stepTalk(props: Props) {
  const { run, two, checkpoint, kickOff } = props;
  const due = duePromotion(two);
  if (due) return <PromotionCall run={run} two={two} cast={due} start={promotion => { kickOff({ promotion }); }} />;
  const step = nextStep(two);
  if (step?.kind === "drive") return <StoryTalk run={run} two={two} story={step.story} start={story => { kickOff({ story }); }} />;
  if (step?.kind === "auction") return <LockDay run={run} two={two} checkpoint={checkpoint} />;
  if (step?.kind === "wages") return <Wages run={run} two={two} checkpoint={checkpoint} />;
  if (step?.kind === "choice") return <ChoiceTalk run={run} two={two} choice={step.choice} checkpoint={checkpoint} />;
  return clubTalk(props);
}
