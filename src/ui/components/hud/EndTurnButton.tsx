import { GamePhase } from "@/types/GameState";
import React, { useEffect, useRef, useState } from "react";
import { cx, hudButtonClass, KeyBadge } from "../componentWarehouse/HudKit";
import { useHotkey } from "../../hotkeys";
import { PadHold } from "../../pad/PadGlyph";
import { getActiveOnlineMatch } from "../../../network/OnlineMatch";
import { useHeldOnline } from "../../hooks/useHeldOnline";

const END_TURN_HOLD_MS = 650;

interface EndTurnButtonProps {
  onClick: () => void;
  disabled?: boolean;
  phase: GamePhase;

  kickoffTurn?: string | null;

  activeTeamId: string | null;

  hold?: boolean;
}

export const EndTurnButton: React.FC<EndTurnButtonProps> = ({
  onClick,
  disabled,
  phase,
  kickoffTurn = null,
  activeTeamId,
  hold = false,
}) => {
  const held = useHeldOnline();
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const button = useRef<HTMLButtonElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (hintTimer.current) clearTimeout(hintTimer.current);
    },
    []
  );

  const online = getActiveOnlineMatch();
  const shown =
    (phase === GamePhase.PLAY || kickoffTurn !== null) &&
    (!online || online.myTeamId === activeTeamId);

  const label = kickoffTurn ? `End ${kickoffTurn}` : "End Turn";
  useHotkey("shift+e", onClick, shown && !disabled && !held && !hold, button);
  if (!shown) {
    return null;
  }

  if (!hold) {
    return (
      <button
        ref={button}
        data-testid="end-turn"
        data-pad-hold=""
        onClick={onClick}
        disabled={disabled || held}
        className={cx(hudButtonClass("ghost", "lg", true), "end-turn relative overflow-hidden !px-3")}
      >
        {label}
        <KeyBadge hotkey="shift+e" />
        <PadHold />
      </button>
    );
  }

  const startHold = () => {
    if (timer.current) return;
    setHint(false);
    setHolding(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      navigator.vibrate?.(15);
      onClick();
    }, END_TURN_HOLD_MS);
  };
  const stopHold = () => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);

    setHint(true);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => {
      setHint(false);
    }, 1500);
  };

  return (
    <div className="relative w-[112px]">
      {hint && (
        <div
          role="status"
          className="absolute bottom-full right-0 mb-2 whitespace-nowrap rounded-hud border border-hud-gold/50 bg-hud-ink/95 px-2.5 py-1.5 font-hud-label text-hud-sm font-bold uppercase tracking-[0.05em] text-hud-gold shadow-hud"
        >
          Hold to end {kickoffTurn ?? "the turn"}
        </div>
      )}
      <button
        data-testid="end-turn"
        data-pad-hold=""
        disabled={disabled || held}
        onPointerDown={startHold}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
        onContextMenu={(e) => {
          e.preventDefault();
        }}
        onClick={(e) => e.detail === 0 && onClick()}
        className={cx(
          hudButtonClass("ghost", "md", true),
          "end-turn relative select-none flex-col !gap-0.5 overflow-hidden !px-2 py-1 [-webkit-touch-callout:none]"
        )}
      >
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 bg-white/30 ease-linear"
          style={{
            width: holding ? "100%" : "0%",
            transitionProperty: "width",
            transitionDuration: holding
              ? `${String(END_TURN_HOLD_MS)}ms`
              : "0ms",
          }}
        />
        <span className="relative leading-none">{label}</span>
        <span className="relative font-hud-label text-hud-2xs font-bold tracking-[0.12em] opacity-80">
          Hold
        </span>
        <PadHold />
      </button>
    </div>
  );
};
