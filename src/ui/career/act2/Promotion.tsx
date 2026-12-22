import { useState } from "react";
import type { Career, Result } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { Fixture } from "../Fixture";
import { entry } from "../squad";
import { ClubTalk } from "./ClubTalk";
import { promotionDrive, outcome } from "./promotionDrive";
import { afterScene, beforeScene, promotionEvent } from "./promotionScenes";
import { becomes, promote, type CastKey, type Promotion } from "./promotions";

interface CallProps {
  run: Career;
  two: ActTwo;
  cast: CastKey;
  start: (promotion: Promotion) => void;
}

export function PromotionCall({ run, two, cast, start }: CallProps) {
  const [pick, choose] = useState(0);
  const event = promotionEvent(cast);
  const player = two.club.find(member => member.cast === cast);
  const positions = player ? becomes(player) : [];
  if (!event || positions.length === 0) return null;
  return <ClubTalk run={run} two={two} scene={beforeScene(event, positions)} finishLabel="To the pitch"
    onReply={reply => { choose(reply ?? 0); }}
    finish={() => { start({ cast, position: entry(positions, Math.min(pick, positions.length - 1)) }); }} />;
}

interface DriveProps {
  run: Career;
  two: ActTwo;
  promotion: Promotion;
  finish: (next: Career) => void;
}

export function PromotionDrive({ run, two, promotion, finish }: DriveProps) {
  const [drive] = useState(() => promotionDrive(run, two, promotion));
  const [result, settle] = useState<Result>();
  const event = promotionEvent(promotion.cast);
  if (!drive || !event) return null;
  if (!result) return <Fixture drive={drive} task={drive.task ?? event.task} complete={settle} />;
  return <main className="cw">
    <ClubTalk run={run} two={two} scene={afterScene(event, outcome(result), two)}
      finish={() => { finish({ ...run, actTwo: promote(two, promotion) }); }} />
  </main>;
}
