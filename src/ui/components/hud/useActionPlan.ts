import { useState } from "react";
import { type IEventBus } from "../../../services/EventBus";
import { GameEventNames } from "../../../types/events";
import type { ActionPlanSummary } from "../../../game/rules/actionPlan";
import { useEventBus } from "../../hooks/useEventBus";

export function useActionPlan(eventBus: IEventBus): ActionPlanSummary | null {
  const [plan, setPlan] = useState<ActionPlanSummary | null>(null);
  useEventBus(eventBus, GameEventNames.UI_ActionPlan, setPlan);
  useEventBus(eventBus, GameEventNames.TurnStarted, () => {
    setPlan(null);
  });
  return plan;
}
