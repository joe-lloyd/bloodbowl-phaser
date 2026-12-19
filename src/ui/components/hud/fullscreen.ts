import { useEffect } from "react";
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

function enterOnce(): void {
  if (!document.fullscreenElement) void goFullscreen();
}

export function useMatchFullscreen(): void {
  useEffect(() => {
    if (!hidesBarsInMatches()) return;
    enterOnce();
    document.addEventListener("pointerup", enterOnce, { capture: true });
    return () => {
      document.removeEventListener("pointerup", enterOnce, { capture: true });
      if (document.fullscreenElement) void leaveFullscreen();
    };
  }, []);
}
