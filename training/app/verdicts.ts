import {
  cx,
  type HudTone,
} from "../../src/ui/components/componentWarehouse/hudTone";
import type { Judgement } from "../boundary/schemas";

export type Interval = { low: number; high: number } | null;

const toneOf = (interval: Interval): HudTone | null => {
  if (!interval) return null;
  if (interval.high < 0) return "bad";
  return interval.low > 0 ? "good" : null;
};

export function toneClass(interval: Interval) {
  const tone = toneOf(interval);
  return cx(
    tone === "bad" && "text-hud-bad",
    tone === "good" && "text-hud-good"
  );
}

export const VERDICT: Record<
  Judgement["verdict"],
  { tone: HudTone; label: string }
> = {
  passes: { tone: "good", label: "Passes" },
  fails: { tone: "bad", label: "Fails" },
  replicate: { tone: "warn", label: "Replicate" },
  incomplete: { tone: "warn", label: "Incomplete" },
};
