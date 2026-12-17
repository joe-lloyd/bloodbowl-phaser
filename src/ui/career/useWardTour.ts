import { useState } from "react";
import { browserStorage } from "../../game/persistence/browserStorage";
import type { Stop } from "./week";

export const directions = [
  {
    focus: "Crown", stops: ["Crown"], mood: "fired",
    line: "Seven fit at Crown by Sunday or Venn keeps our rent. Each outing costs a day.",
  },
  {
    focus: "Treatment", stops: ["Training", "Treatment"], mood: "quiet",
    line: "Train at Nell’s yard for a re-roll. Anyone limping? The infirmary heals the lot.",
  },
  {
    focus: "Pip", stops: ["Pip", "Wick"], mood: "fired",
    line: "Sign Pip at the Bent Penny or Wick at the gates. Tap a gold building to see the deal.",
  },
] as const;

function firstVisit(key: string) {
  try {
    return !browserStorage()?.getItem(key);
  } catch {
    return true;
  }
}

export function useWardTour(uid: string | null, day: number) {
  const key = uid ? "ward-tour-account-" + uid : "ward-tour-guest";
  const [index, setIndex] = useState(() => day === 0 && firstVisit(key) ? 0 : -1);
  const step = directions[index];
  function dismiss() {
    if (!step) return;
    setIndex(-1);
    try {
      browserStorage()?.setItem(key, "seen");
    } catch {
      return;
    }
  }
  function highlights(stop: Stop) {
    return step?.stops.some(s => s === stop);
  }
  return { index, step, highlights, dismiss, setIndex };
}
