import { type RefObject, useEffect } from "react";
import { keepScreenAwake } from "../boundary/screenWake";
import { startMatchDiceLog } from "../game/persistence/diceLogStore";
import { MatchAutosave } from "../game/persistence/MatchAutosave";
import { clearMatchSave } from "../game/persistence/MatchSaveRepository";
import { getActiveOnlineMatch } from "../network/OnlineMatch";
import { GameEventNames } from "../types/events";
import { GamePhase } from "../types/GameState";
import type { HostEventBus } from "./HostEventBus";
import { openRustMatch, type RustMatch, type RustMatchStart } from "./RustMatch";

const PITCH_KEYS = new Set(["Escape", "0", "1"]);

declare global {
  var __rustMatch: RustMatch | undefined;
}

function pressPitchKey(match: RustMatch, event: KeyboardEvent): void {
  const isTyping = event.target instanceof HTMLElement && event.target.isContentEditable;
  const isField =
    event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
  if (PITCH_KEYS.has(event.key) && !isTyping && !isField) match.host.pressKey(event.key);
}

function startLogs(match: RustMatch, eventBus: HostEventBus, resumed: boolean) {
  const { service, teams, mirror, host } = match;
  const autosave = new MatchAutosave(eventBus, service, () => match.capture(), {
    choiceOpen: () => mirror.pending !== null || !host.isCaughtUp(),
  });
  autosave.start();
  const diceLog = startMatchDiceLog({
    eventBus,
    getState: () => mirror.state,
    mode: getActiveOnlineMatch()?.kind ?? "local",
    seed: 0,
    teams: [...teams],
    resumed,
  });
  return () => {
    autosave.dispose();
    diceLog.dispose();
    if (mirror.state.phase === GamePhase.GAME_OVER) clearMatchSave();
  };
}

function showOn(box: HTMLElement, match: RustMatch): () => void {
  const canvas = document.createElement("canvas");
  box.append(canvas);
  match.host.attach(canvas);
  const press = (event: KeyboardEvent) => {
    pressPitchKey(match, event);
  };
  globalThis.addEventListener("keydown", press);
  const awake = keepScreenAwake();
  return () => {
    globalThis.removeEventListener("keydown", press);
    awake.dispose();
    canvas.remove();
  };
}

function run(match: RustMatch, eventBus: HostEventBus, resumed: boolean): () => void {
  Object.assign(globalThis, { __rustMatch: match });
  const stopLogs = startLogs(match, eventBus, resumed);
  const box = document.querySelector<HTMLElement>("#game-container");
  const leave = box ? showOn(box, match) : undefined;
  if (resumed) eventBus.tell(GameEventNames.GameStateRestored, match.mirror.state);
  return () => {
    stopLogs();
    leave?.();
    match.close();
    Object.assign(globalThis, { __rustMatch: undefined });
  };
}

export function useRustMatch(
  start: RustMatchStart | null,
  eventBus: HostEventBus,
  opened: RefObject<RustMatch | null>
): void {
  useEffect(() => {
    if (!start) return;
    let live = true;
    let stop: (() => void) | undefined;
    openRustMatch(start, eventBus)
      .then((match) => {
        if (!live) {
          match.close();
          return;
        }
        opened.current = match;
        stop = run(match, eventBus, start.save !== undefined);
      })
      .catch((error: unknown) => {
        console.error("[Rust] the match could not start:", error);
      });
    return () => {
      live = false;
      opened.current = null;
      stop?.();
    };
  }, [start, eventBus, opened]);
}
