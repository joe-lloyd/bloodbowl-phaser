import React, { useState, useEffect } from "react";
import type { EventBus } from "../../../services/EventBus";
import { GameEventNames, type MatchMoment } from "../../../types/events";

interface TurnoverOverlayProps {
  eventBus: EventBus;
}

export const TurnoverOverlay: React.FC<TurnoverOverlayProps> = ({
  eventBus,
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const present = (moment: MatchMoment | null) => {
      setIsVisible(moment?.kind === "turnover");
      if (moment?.kind === "turnover") setMessage(moment.reason);
    };
    eventBus.on(GameEventNames.UI_PresentMoment, present);
    return () => {
      eventBus.off(GameEventNames.UI_PresentMoment, present);
    };
  }, [eventBus]);

  if (!isVisible) return null;

  return (
    <div
      data-testid="turnover-moment"
      className="absolute inset-0 z-[200] flex items-center justify-center bg-[linear-gradient(transparent,rgba(23,9,10,0.6),transparent)] pointer-events-none"
    >
      <div className="flex max-w-[90vw] flex-col items-center animate-hud-in">
        <div className="-skew-x-12 border-y-2 border-[#ffb5a2] bg-[#b62539] px-6 py-2 shadow-hud">
          <h1 className="skew-x-12 font-hud-display text-[clamp(32px,10vw,76px)] uppercase leading-none tracking-[0.02em] text-white">
            TURNOVER
          </h1>
        </div>

        <div className="-skew-x-12 bg-[#0c202e] px-4 py-2 text-center">
          <span className="block skew-x-12 font-hud-label text-hud-lg phone:text-hud-base font-bold uppercase tracking-wide [overflow-wrap:anywhere] text-hud-bone">
            {message}
          </span>
        </div>
      </div>
    </div>
  );
};
