import { useSyncExternalStore } from "react";
import { offlineArt, subscribeOfflineArt, type OfflineArt } from "../../boundary/offlineArt";

export function useOfflineArt(): OfflineArt {
  return useSyncExternalStore(subscribeOfflineArt, offlineArt);
}
