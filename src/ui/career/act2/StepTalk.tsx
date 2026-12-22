import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { ChoiceTalk } from "./ChoiceTalk";
import { ClubTalk } from "./ClubTalk";
import { LockDay } from "./LockDay";
import type { ActTwoOuting } from "./LeagueMatch";
import { PromotionCall } from "./Promotion";
import { duePromotion } from "./promotions";
import { advance, nextStep, onMatchday } from "./script";
import { alfsList } from "./standIns";
import { ClosingShift } from "./ClosingShift";
import { FirstBack } from "./FirstBack";
import { Van } from "./Van";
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
  if (onMatchday(two)) return <ClubTalk run={run} two={two} scene={alfsList(two)} finishLabel="To the pitch" finish={() => { kickOff({}); }} />;
  return null;
}

const pages = { auction: LockDay, wages: Wages, van: Van, shift: ClosingShift, homecoming: FirstBack };

function isPage(kind: string | undefined): kind is keyof typeof pages {
  return kind !== undefined && kind in pages;
}

export function stepTalk(props: Props) {
  const { run, two, checkpoint, kickOff } = props;
  const due = duePromotion(two);
  if (due) return <PromotionCall run={run} two={two} cast={due} start={promotion => { kickOff({ promotion }); }} />;
  const step = nextStep(two);
  if (step?.kind === "drive") return <StoryTalk run={run} two={two} story={step.story} start={story => { kickOff({ story }); }} />;
  if (isPage(step?.kind)) {
    const Page = pages[step.kind];
    return <Page run={run} two={two} checkpoint={checkpoint} />;
  }
  if (step?.kind === "choice") return <ChoiceTalk run={run} two={two} choice={step.choice} checkpoint={checkpoint} />;
  return clubTalk(props);
}
