import { useState } from "react";
import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import type { OfferTo } from "./calendar";
import { ClubTalk } from "./ClubTalk";
import { offered, settleOffer, stays } from "./offers";
import { answerScene, nobodyToAsk, offerScene } from "./offerScenes";
import { advance } from "./script";

interface Props {
  run: Career;
  two: ActTwo;
  to: OfferTo;
  checkpoint: (next: Career) => void;
}

export function OfferTalk({ run, two, to, checkpoint }: Props) {
  const [asked, ask] = useState(true);
  const [answered, answer] = useState(false);
  const player = offered(two, to);
  const settle = (next: ActTwo) => { checkpoint({ ...run, actTwo: advance(next) }); };
  if (!player) return <ClubTalk run={run} two={two} scene={nobodyToAsk} finish={() => { settle(two); }} />;
  if (!answered) return <ClubTalk key="offer" run={run} two={two} scene={offerScene(player)} finishLabel="Next"
    onReply={reply => { ask(reply !== 1); }} finish={() => { answer(true); }} />;
  return <ClubTalk key="answer" run={run} two={two} scene={answerScene(player, asked)}
    finish={() => { settle(settleOffer(two, player, stays(player, asked))); }} />;
}
