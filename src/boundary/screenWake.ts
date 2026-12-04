export interface ScreenWake {
  dispose(): void;
}

const NO_WAKE: ScreenWake = { dispose: () => undefined };

function wakeLockOf(): WakeLock | null {
  if (typeof navigator === "undefined" || typeof document === "undefined")
    return null;
  return "wakeLock" in navigator ? navigator.wakeLock : null;
}

export function keepScreenAwake(): ScreenWake {
  const wakeLock = wakeLockOf();
  if (!wakeLock) return NO_WAKE;

  let active = true;
  let requesting = false;
  let held: WakeLockSentinel | null = null;

  const keep = (sentinel: WakeLockSentinel | null): void => {
    requesting = false;
    if (!sentinel) return;
    if (active) held = sentinel;
    else void sentinel.release().catch(() => undefined);
  };
  const request = async (): Promise<void> => {
    const holding = held !== null && !held.released;
    if (!active || requesting || holding) return;
    if (document.visibilityState !== "visible") return;
    requesting = true;
    keep(await wakeLock.request("screen").catch(() => null));
  };
  const retry = (): void => {
    void request();
  };

  document.addEventListener("visibilitychange", retry);
  document.addEventListener("pointerdown", retry);
  retry();

  return {
    dispose() {
      active = false;
      document.removeEventListener("visibilitychange", retry);
      document.removeEventListener("pointerdown", retry);
      void held?.release().catch(() => undefined);
      held = null;
    },
  };
}
