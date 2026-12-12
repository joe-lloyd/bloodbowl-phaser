import { useState } from "react";
import type { IEventBus } from "../../../services/EventBus";
import { GameEventNames } from "../../../types/events";
import { useEventBus } from "../../hooks/useEventBus";
import { RollPresentation, type RollBannerText } from "./rollBannerState";
export function RollBanner({
  eventBus,
  phone = false,
}: {
  eventBus: IEventBus;
  phone?: boolean;
}) {
  const [banner, setBanner] = useState<RollBannerText | null>(null);
  const [presentation] = useState(() => new RollPresentation(setBanner));
  useEventBus(eventBus, GameEventNames.ArmorRolled, presentation.onArmour);
  useEventBus(eventBus, GameEventNames.InjuryRolled, presentation.onInjury);
  useEventBus(eventBus, GameEventNames.UI_DiceThrow, presentation.onThrow);
  useEventBus(eventBus, GameEventNames.UI_PresentMoment, presentation.onMoment);
  useEventBus(eventBus, GameEventNames.PhaseChanged, presentation.onPhase);
  if (!banner) return null;
  return (
    <div
      data-testid="roll-banner"
      data-result={banner.result ? "" : undefined}
      className={phone ? "roll-report compact" : "roll-report floating"}
    >
      {banner.dice && <strong>{banner.dice}</strong>}
      <div>
        <p>{banner.headline}</p>
        <span>{banner.subtitle}</span>
      </div>
    </div>
  );
}
