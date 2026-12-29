import { onPadConnected } from "../../boundary/gamepad";
import type { PadPilot } from "./PadPilot";

export function mountPad(): () => void {
  let pilot: PadPilot | null = null;
  let mounted = true;
  const start = async (): Promise<void> => {
    try {
      const module = await import("./PadPilot");
      pilot ??= new module.PadPilot();
      if (mounted) pilot.start();
    } catch (error: unknown) {
      console.warn("[Pad] controller support did not load", error);
    }
  };
  const off = onPadConnected(() => {
    void start();
  });
  return () => {
    mounted = false;
    off();
    pilot?.stop();
  };
}
