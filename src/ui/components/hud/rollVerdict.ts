import { InjuryResult } from "../../../game/controllers/InjuryController";
import type { GameEventMap } from "../../../services/EventBus";
import type { GameEventNames } from "../../../types/events";

export interface Verdict {
  title: string;
  value?: string;
  mark: "made" | "missed";
}

const INJURIES: Record<InjuryResult, string> = {
  [InjuryResult.STUNNED]: "Stunned",
  [InjuryResult.KO]: "Knocked out",
  [InjuryResult.BADLY_HURT]: "Casualty",
  [InjuryResult.SERIOUSLY_HURT]: "Casualty",
  [InjuryResult.DEAD]: "Casualty",
};

export function armourVerdict({ broken, roll }: GameEventMap[typeof GameEventNames.ArmorRolled]): Verdict {
  return { title: broken ? "Broken" : "Holds", value: String(roll), mark: broken ? "missed" : "made" };
}

export function injuryVerdict(injury: GameEventMap[typeof GameEventNames.InjuryRolled]): Verdict {
  const isReserve = injury.stunnedToReserves === true && injury.result === InjuryResult.STUNNED;
  if (isReserve) return { title: "Reserves", mark: "missed" };
  return { title: injury.casualtyRoll ? "Casualty" : INJURIES[injury.result], mark: "missed" };
}
