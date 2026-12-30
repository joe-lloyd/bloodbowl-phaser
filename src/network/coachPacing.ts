import type { HeadlessCommand } from "../headless/protocol";

const READ_THE_DICE_MS = 450;
const NEXT_ACTION_MS = 150;

const PAUSES: Partial<Record<HeadlessCommand["type"], number>> = {
  "place-player": 15,
  "remove-player": 15,
  "end-activation": 0,
  "choose-block-result": READ_THE_DICE_MS,
  "team-reroll-block": READ_THE_DICE_MS,
  "keep-block-dice": READ_THE_DICE_MS,
  "pro-reroll-block": READ_THE_DICE_MS,
  "brawler-reroll-block": READ_THE_DICE_MS,
  "veteran-reroll-block": READ_THE_DICE_MS,
  "use-reroll": READ_THE_DICE_MS,
};

export const pause = ({ type }: HeadlessCommand): number => PAUSES[type] ?? NEXT_ACTION_MS;

export function whenWatched(): Promise<void> {
  if (typeof document === "undefined" || !document.hidden)
    return Promise.resolve();
  return new Promise((resolve) => {
    const onShow = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", onShow);
      resolve();
    };
    document.addEventListener("visibilitychange", onShow);
  });
}
