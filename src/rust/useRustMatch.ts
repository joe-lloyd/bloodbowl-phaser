import { useEffect, useState } from "react";
import { loadRustModule } from "../boundary/rustHost";
import { drawsFor } from "../game/presentation/screenSettled";
import { keepScreenAwake } from "../boundary/screenWake";
import { startMatchDiceLog } from "../game/persistence/diceLogStore";
import { MatchAutosave } from "../game/persistence/MatchAutosave";
import { clearMatchSave, type MatchSaveRepository } from "../game/persistence/MatchSaveRepository";
import { getActiveOnlineMatch, setActiveOnlineMatch } from "../network/OnlineMatch";
import { GameEventNames } from "../types/events";
import { GamePhase } from "../types/GameState";
import { startLab } from "./startLab";
import { startComputerSession } from "./computerSession";
import type { HostEventBus } from "./HostEventBus";
import { RustMatch, type RustMatchStart } from "./RustMatch";

declare global {
  var __rustMatch: RustMatch | undefined;
}

interface Start extends RustMatchStart {
  saveSlot: MatchSaveRepository | undefined;
}

function startLogs(match: RustMatch, eventBus: HostEventBus, start: Start) {
  const { service, teams, mirror, host } = match;
  const local = start.viewer?.company !== "online";
  const autosave = new MatchAutosave(eventBus, {
    whenIdle: () => host.caughtUp(),
    midChoice: () => !host.isAtRest() || !host.isCaughtUp() || mirror.pending !== null ||
      service.isTurnoverInProgress() || service.isKickoffTableResolving() ||
      (service.kickInTheAir() !== null && !service.getKickoffEventStep()),
  }, () => match.capture(), {
    ...(start.saveSlot && { repository: start.saveSlot }),
  });
  if (local) autosave.start();
  const diceLog = startMatchDiceLog({
    eventBus,
    getState: () => mirror.state,
    mode: getActiveOnlineMatch()?.kind ?? "local",
    seed: match.seed,
    teams: [...teams],
    resumed: match.opening.kind === "resume",
  });
  return () => {
    autosave.dispose();
    diceLog.dispose();
    if (local && !start.keepsFullTime && mirror.state.phase === GamePhase.GAME_OVER) clearMatchSave(start.saveSlot);
  };
}

function showOn(box: HTMLElement, match: RustMatch): () => void {
  const canvas = match.start.lab?.canvas ?? document.createElement("canvas");
  box.append(canvas);
  match.host.attach(canvas);
  const drawn = drawsFor(match.eventBus, () => match.host.boardDrawn());
  const awake = keepScreenAwake();
  return () => {
    drawn();
    awake.dispose();
    canvas.remove();
  };
}

function seatComputer(match: RustMatch, eventBus: HostEventBus, start: RustMatchStart) {
  if (!start.computer) return;
  const session = startComputerSession({ match, eventBus, ...start.computer });
  setActiveOnlineMatch(session);
  return () => {
    session.close();
    if (getActiveOnlineMatch() === session) setActiveOnlineMatch(null);
  };
}

function run(match: RustMatch, eventBus: HostEventBus, start: Start): () => void {
  const resumed = match.opening.kind === "resume";
  const pageBus = globalThis.eventBus;
  Object.assign(globalThis, { __rustMatch: match, eventBus });
  const box = document.querySelector<HTMLElement>("#game-container");
  const leave = box ? showOn(box, match) : undefined;
  const leaveComputer = seatComputer(match, eventBus, start);
  if (resumed || start.lab) {
    const { state } = match.mirror;
    eventBus.tell(GameEventNames.PhaseChanged, {
      phase: state.phase,
      ...(state.subPhase !== undefined && { subPhase: state.subPhase }),
    });
    eventBus.tell(GameEventNames.GameStateRestored, state);
  }
  const stop = start.lab ? startLab(match) : startLogs(match, eventBus, start);
  return () => {
    leaveComputer?.();
    stop();
    leave?.();
    if (start.viewer?.company !== "online") match.close();
    if (start.lab) match.host.free();
    if (globalThis.__rustMatch === match)
      Object.assign(globalThis, { __rustMatch: undefined, eventBus: pageBus });
  };
}

export function useRustMatch(
  start: RustMatchStart | null,
  eventBus: HostEventBus,
  place: { saveSlot?: MatchSaveRepository | undefined; connected?: RustMatch }
): boolean {
  const { saveSlot, connected } = place;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!start) return;
    let live = true;
    let stop: (() => void) | undefined;
    loadRustModule()
      .then(({ Host: hosts }) => {
        if (!live) return;
        const match = connected ?? new RustMatch({ hosts, start, eventBus });
        stop = run(match, eventBus, { ...start, saveSlot });
      })
      .catch((error: unknown) => {
        if (!live) return;
        console.error("[Rust] the match could not start:", error);
        setFailed(true);
      });
    return () => {
      live = false;
      stop?.();
    };
  }, [start, eventBus, saveSlot, connected]);
  return failed;
}
