import type { HudTone } from "../../src/ui/components/componentWarehouse/hudTone";
import type { TeamView } from "../boundary/schemas";

type SkillUse = TeamView["positions"][number]["skills"][number]["use"];

export const USE: Record<
  SkillUse,
  { tone: HudTone; label: string; meaning: string }
> = {
  chooses: {
    tone: "good",
    label: "Chooses",
    meaning: "the coach plans when to use it",
  },
  prices: {
    tone: "info",
    label: "Prices",
    meaning: "counted in the coach's odds or values",
  },
  engine: {
    tone: "neutral",
    label: "Engine",
    meaning: "the rules apply it; the coach leaves it out",
  },
  ignores: {
    tone: "bad",
    label: "Ignores",
    meaning: "a choice or risk the coach never weighs",
  },
};
