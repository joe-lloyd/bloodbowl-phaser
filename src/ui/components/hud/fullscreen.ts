import { useEffect, useSyncExternalStore } from "react";
import { hidesBarsInMatches } from "../../../boundary/pwa";

export async function goFullscreen(): Promise<void> {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    return;
  }
}

async function leaveFullscreen(): Promise<void> {
  try {
    await document.exitFullscreen();
  } catch {
    return;
  }
}

function enterUntilEntered(listening: AbortController): void {
  if (document.fullscreenElement) {
    listening.abort();
    return;
  }
  void goFullscreen();
}

export function useMatchFullscreen(): void {
  useEffect(() => {
    if (!hidesBarsInMatches()) return;
    const listening = new AbortController();
    const enter = () => {
      enterUntilEntered(listening);
    };
    document.addEventListener("pointerup", enter, { capture: true, signal: listening.signal });
    document.addEventListener("fullscreenchange", enter, { signal: listening.signal });
    enter();
    return () => {
      listening.abort();
      if (document.fullscreenElement) void leaveFullscreen();
    };
  }, []);
}

function watchFullscreen(onChange: () => void): () => void {
  document.addEventListener("fullscreenchange", onChange);
  return () => {
    document.removeEventListener("fullscreenchange", onChange);
  };
}

function barsShowingInMatch(): boolean {
  return hidesBarsInMatches() && !document.fullscreenElement;
}

export function useFullscreenOffer(): boolean {
  return useSyncExternalStore(watchFullscreen, barsShowingInMatch, () => false);
}
