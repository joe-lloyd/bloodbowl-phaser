import { useEffect, useRef, useState, type RefObject } from "react";
import type { EventBus } from "../../../services/EventBus";
import { FlatDice } from "./BlockTray";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { PHONE_QUERY } from "../../../game/presentation/phoneLayout";
import { diceTrayStage, showingBlock, trayColor } from "./diceTrayStage";
import { WordsTray } from "./WordsTray";
import { wordsMode } from "./rollWords";
import { PhoneDice } from "./PhoneDice";
import { DiceTrayController, type Queued } from "./diceTrayController";
import { useWarmDice } from "./useWarmDice";

export function DiceTray({ eventBus }: { eventBus: EventBus }) {
  const host = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState<Queued | null>(null);
  useWarmDice();
  useEffect(() => {
    const controller = new DiceTrayController(eventBus, host, setCurrent);
    controller.start();
    return () => {
      controller.stop();
    };
  }, [eventBus]);
  return <DiceTrayView current={current} host={host} eventBus={eventBus} />;
}
function DiceTrayView({
  current,
  host,
  eventBus,
}: {
  current: Queued | null;
  host: RefObject<HTMLDivElement | null>;
  eventBus: EventBus;
}) {
  const color = current ? trayColor(current) : undefined;
  const phone = useMediaQuery(PHONE_QUERY);
  if (wordsMode !== "now") return <WordsTray current={current} host={host} eventBus={eventBus} phone={phone} />;
  if (phone)
    return (
      <PhoneDice current={current} color={color} host={host} eventBus={eventBus} />
    );
  return (
    <div
      data-testid="dice-tray"
      data-hud-frame="bottom"
      aria-hidden={!current}
      data-dice={diceTrayStage(current)}
      className={`hud-slab pointer-events-none absolute bottom-4 pad:bottom-12 left-1/2 z-[110] w-[420px] max-w-[50vw] -translate-x-1/2 overflow-hidden transition-all duration-200 ${
        current ? "opacity-100" : "translate-y-2 opacity-0"
      }`}
      style={{ borderTop: color ? `3px solid ${color}` : undefined }}
    >
      <DiceTrayHeader
        current={current}
        {...(color === undefined ? {} : { color: color })}
      />
      <DiceTrayBody
        current={current}
        host={host}
        eventBus={eventBus}
        {...(color === undefined ? {} : { color })}
      />
    </div>
  );
}
function trayCaption(current: Queued | null) {
  return current?.settled ? current.result : current?.title;
}

function DiceTrayHeader({
  current,
  color,
}: {
  current: Queued | null;
  color?: string;
}) {
  return (
    <div className="flex min-h-[34px] items-center justify-between gap-3 border-b border-hud-gold/20 px-3 py-1.5">
      <span
        data-testid="dice-tray-team"
        className="flex shrink-0 items-center gap-1.5 font-hud-label text-hud-sm font-bold uppercase tracking-[0.12em] text-hud-bone"
      >
        {color && (
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-[2px] ring-1 ring-white/40"
            style={{ backgroundColor: color }}
          />
        )}
        {current?.shared?.event ?? current?.teamName}
      </span>
      <span
        className={`line-clamp-2 text-right font-hud-label text-hud-sm font-semibold uppercase tracking-[0.05em] ${
          current?.settled ? "text-hud-bone" : "text-hud-dim"
        }`}
      >
        {showingBlock(current) ? null : trayCaption(current)}
      </span>
    </div>
  );
}

function DiceTrayBody({
  current,
  host,
  eventBus,
  color,
}: {
  current: Queued | null;
  host: RefObject<HTMLDivElement | null>;
  eventBus: EventBus;
  color?: string;
}) {
  const pickable = showingBlock(current);
  return (
    <div className="relative">
      <div
        ref={host}
        data-testid="dice-tray-dice"
        className={`h-[220px] w-full bg-[radial-gradient(ellipse_at_50%_85%,rgba(44,48,57,0.6),transparent_70%)] ${pickable ? "pointer-events-auto" : ""}`}
      />
      {current?.settled && current.failed !== undefined && (
        <FlatDice
          roll={current}
          {...(color === undefined ? {} : { color: color })}
          eventBus={eventBus}
        />
      )}
    </div>
  );
}
