import { useState } from "react";
import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import type { ChoiceKey } from "./calendar";
import { choices } from "./choices";
import { ClubTalk } from "./ClubTalk";
import { advance } from "./script";

interface Props {
  run: Career;
  two: ActTwo;
  choice: ChoiceKey;
  checkpoint: (next: Career) => void;
}

export function ChoiceTalk({ run, two, choice, checkpoint }: Props) {
  const [pick, choose] = useState(0);
  const [answered, answer] = useState(false);
  const { ask, answer: reply, settle } = choices[choice];
  const after = reply?.(two, pick);
  const finish = () => { checkpoint({ ...run, actTwo: advance(settle(two, pick, run)) }); };
  if (answered && after) return <ClubTalk key="answer" run={run} two={two} scene={after} finish={finish} />;
  return <ClubTalk key="ask" run={run} two={two} scene={ask(two, run)} finishLabel={after ? "Next" : "Squad sheet"}
    onReply={i => { choose(i ?? 0); }} finish={after ? () => { answer(true); } : finish} />;
}
