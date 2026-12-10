import type { RouteRoll } from "./rollPreview";
import type { SkillType } from "../../types/Skills";
import type { SwoopFacing } from "./throwTeammate";

export type FinishPick = "plain" | "hailMary" | SwoopFacing;

export interface PlanChoice {
  label: string;
  picked: FinishPick;
  options: { pick: FinishPick; label: string; name: string }[];
}

export type PlanRollKind =
  | RouteRoll["type"]
  | "gate"
  | "standUp"
  | "pass"
  | "catch"
  | "throw"
  | "armour";

interface PlanRoll {
  kind: PlanRollKind;
  name: string;
  target: number;
  reroll: SkillType | null;
}

export interface PlanStage {
  label: string;
  rolls: PlanRoll[];
  notes: string[];
}

export interface ActionPlanSummary {
  title: string;
  squares: number;
  stages: PlanStage[];
  rerolls: string[];
  blocked: string | null;
  choice: PlanChoice | null;
}
