import { useState } from "react";
import type { Career, Result } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { Fixture } from "../Fixture";
import { ClubTalk } from "./ClubTalk";
import { outcome } from "./promotionDrive";
import { advance } from "./script";
import { afterTrial, beforeTrial, signTam, type TrialCall } from "./trial";
import { trialDrive } from "./trialDrive";

interface CallProps {
  run: Career;
  two: ActTwo;
  start: (call: TrialCall) => void;
}

export function TrialTalk({ run, two, start }: CallProps) {
  const [call, choose] = useState<TrialCall>("tam");
  return <ClubTalk run={run} two={two} scene={beforeTrial(two)} finishLabel="To the pitch"
    onReply={reply => { choose(reply === 1 ? "captain" : "tam"); }} finish={() => { start(call); }} />;
}

interface Props {
  run: Career;
  two: ActTwo;
  call: TrialCall;
  finish: (next: Career) => void;
}

export function TrialDrive({ run, two, call, finish }: Props) {
  const [drive] = useState(() => trialDrive(run, two, call));
  const [result, settle] = useState<Result>();
  if (!result) return <Fixture drive={drive} task={drive.task} complete={settle} />;
  return <main className="cw">
    <ClubTalk run={run} two={two} scene={afterTrial(two, outcome(result))}
      finish={() => { finish({ ...run, actTwo: advance(signTam(two)) }); }} />
  </main>;
}
