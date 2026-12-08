import type { RouteRoll } from "./rollPreview";
import type { SkillType } from "../../types/Skills";

export type PlanRollKind =
  | RouteRoll["type"]
  | "gate"
  | "standUp"
  | "pass"
  | "catch"
  | "throw"
  | "landing"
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
}
