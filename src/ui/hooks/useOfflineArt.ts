import { useEffect, useSyncExternalStore } from "react";
import {
  CORE_FILES,
  keepRosters,
  offlineArt,
  wantOffline,
  type OfflineArt,
} from "../../boundary/offlineArt";
import { runsInstalled } from "../../boundary/pwa";
import { useOfflineArt } from "./offlineArtState";
import { rosterModels } from "../../game/presentation/playerArt";
import type { Team } from "../../types/Team";

function subscribeOnline(listener: () => void): () => void {
  addEventListener("online", listener);
  addEventListener("offline", listener);
  return () => {
    removeEventListener("online", listener);
    removeEventListener("offline", listener);
  };
}

export function useOnline(): boolean {
  const art = useOfflineArt();
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine) && art.reachable;
}

export function rosterReady(art: OfflineArt, rosterName: string): boolean {
  return art.ready.has(CORE_FILES) && rosterModels(rosterName).every((model) => art.ready.has(model));
}

export function useArtMissing(): boolean {
  const art = useOfflineArt();
  const online = useOnline();
  return art.worker && !online && !art.ready.has(CORE_FILES);
}

export function missingBytes(art: OfflineArt, rosterNames: readonly string[]): number {
  const models = new Set([CORE_FILES, ...rosterNames.flatMap((roster) => rosterModels(roster))]);
  return [...models]
    .filter((model) => !art.ready.has(model))
    .reduce((sum, model) => sum + (art.bytes[model] ?? 0), 0);
}

export function useKeepOfflineArt(library: readonly Team[]): void {
  const art = useOfflineArt();
  const own = runsInstalled || art.copyAsked ? library.map((team) => team.rosterName) : [];
  const key = [...new Set([...own, ...art.rosters])]
    .sort((a, b) => a.localeCompare(b))
    .join("|");
  const everything = runsInstalled || art.copyAsked || key !== "";
  useEffect(() => {
    wantOffline({
      models: key ? key.split("|").flatMap((roster) => rosterModels(roster)) : [],
      everything,
    });
  }, [key, everything]);
}

export function keepOpponentArt(rosterName: string): void {
  if (runsInstalled || offlineArt().copyAsked) keepRosters([rosterName]);
}
