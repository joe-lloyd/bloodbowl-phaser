import type { FlowContext } from "../core/GameFlowManager";
import { GameEventNames, type AllEvents } from "../../types/events";
import { awaitPresentation, nextPresentationId } from "../core/presentationGate";
import { waitForDice } from "./diceWatch";

type Pass = AllEvents[typeof GameEventNames.PassAttempted];
type Square = Pass["from"];

function projection(from: Square, to: Square, square: Square): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const along = (square.x - from.x) * dx + (square.y - from.y) * dy;
  return Math.min(0.9, Math.max(0.1, along / (dx * dx + dy * dy)));
}

export function passFlight(
  context: FlowContext,
  pass: Pick<Pass, "playerId" | "from" | "to" | "passType" | "accurate">
) {
  let progress = 0;
  const { eventBus, delay } = context;
  const present = async (leg: Pick<Pass, "finalPosition" | "scatterPath">, until: number) => {
    await waitForDice(context);
    const presentationId = nextPresentationId("pass");
    const shown = awaitPresentation(eventBus, delay, presentationId, 6000);
    const data = { ...pass, ...leg, progress, presentationId };
    if (until < 1) eventBus.emit(GameEventNames.PassApproach, { ...data, until });
    else eventBus.emit(GameEventNames.PassAttempted, data);
    progress = until;
    await shown;
  };
  return {
    approach: async (square: Square) => {
      const until = projection(pass.from, pass.to, square);
      if (until > progress) await present({ finalPosition: pass.to }, until);
    },
    fly: (finalPosition: Square, scatterPath?: Square[]) =>
      present({ finalPosition, ...(scatterPath && { scatterPath }) }, 1),
  };
}
