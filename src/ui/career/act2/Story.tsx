import { useState } from "react";
import type { Career, Result } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { Fixture } from "../Fixture";
import type { StoryKey } from "./calendar";
import { ClubTalk } from "./ClubTalk";
import { outcome } from "./promotionDrive";
import { advance } from "./script";
import { stories } from "./stories";

export interface StoryCall {
  story: StoryKey;
  call: number;
}

interface TalkProps {
  run: Career;
  two: ActTwo;
  story: StoryKey;
  start: (call: StoryCall) => void;
}

export function StoryTalk({ run, two, story, start }: TalkProps) {
  const [call, choose] = useState(0);
  return <ClubTalk run={run} two={two} scene={stories[story].before(two)} finishLabel="To the pitch"
    onReply={reply => { choose(reply ?? 0); }} finish={() => { start({ story, call }); }} />;
}

interface Props extends StoryCall {
  run: Career;
  two: ActTwo;
  finish: (next: Career) => void;
}

export function StoryPlay({ run, two, story, call, finish }: Props) {
  const { drive: prepare, after, settle } = stories[story];
  const [drive] = useState(() => prepare(run, two, call));
  const [result, whistle] = useState<Result>();
  if (!result) return <Fixture drive={drive} task={drive.task} complete={whistle} />;
  const ending = outcome(result);
  return <main className="cw">
    <ClubTalk run={run} two={two} scene={after(two, ending)}
      finish={() => { finish({ ...run, actTwo: advance(settle(two, ending, call)) }); }} />
  </main>;
}
