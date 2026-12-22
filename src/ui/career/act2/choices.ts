import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import type { Scene } from "../story";
import type { ChoiceKey } from "./calendar";
import { inspector } from "./actThreeOpening";
import { debt, kitArrives, post } from "./partThree";
import { offered, settleOffer, stays } from "./offers";
import { theName } from "./lastSunday";
import { teamSheet } from "./seventhName";
import { ferry } from "./visitors";
import { answerScene, nobodyToAsk, offerScene } from "./offerScenes";

export interface Choice {
  ask: (two: ActTwo, run: Career) => Scene;
  answer?: (two: ActTwo, pick: number) => Scene | undefined;
  settle: (two: ActTwo, pick: number, run: Career) => ActTwo;
}

function offer(to: "brass" | "recruit"): Choice {
  return {
    ask: two => {
      const player = offered(two, to);
      return player ? offerScene(player) : nobodyToAsk;
    },
    answer: (two, pick) => {
      const player = offered(two, to);
      return player && answerScene(player, pick === 0);
    },
    settle: (two, pick) => {
      const player = offered(two, to);
      return player ? settleOffer(two, player, stays(player, pick === 0)) : two;
    },
  };
}

export const choices: Record<ChoiceKey, Choice> = {
  brass: offer("brass"), recruit: offer("recruit"), post, debt, kit: kitArrives, inspector, ferry, name: theName, sheet: teamSheet,
};
