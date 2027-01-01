import { useEffect, useRef, useState } from "react";
import type { EventBus } from "../../../services/EventBus";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { PHONE_QUERY } from "../../../game/presentation/phoneLayout";
import { NO_DICE, nextView } from "./actionSteps";
import { DiceBox } from "./DiceBox";
import { DiceTrayController } from "./diceTrayController";
import { useWarmDice } from "./useWarmDice";
import { FIGURE, useWarmFigures } from "./useWarmFigures";

export function DiceTray({ eventBus }: { eventBus: EventBus }) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState(NO_DICE);
  const phone = useMediaQuery(PHONE_QUERY);
  useWarmDice();
  useWarmFigures(eventBus, phone ? FIGURE.phone : FIGURE.desktop);
  useEffect(() => {
    const controller = new DiceTrayController(eventBus, host, (item) => {
      setView((before) => nextView(before, item));
    });
    controller.start();
    return () => {
      controller.stop();
    };
  }, [eventBus]);
  return <DiceBox view={view} host={host} eventBus={eventBus} phone={phone} />;
}
