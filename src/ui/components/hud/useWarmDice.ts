import { useEffect } from "react";
import { whenIdle } from "../../whenIdle";

async function warm(): Promise<void> {
  const { warmDice } = await import("../../dice/diceScene");
  await warmDice();
}

export function useWarmDice(): void {
  useEffect(
    () =>
      whenIdle(() => {
        warm().catch((error: unknown) => {
          console.warn("[DiceTray] could not warm the dice", error);
        });
      }),
    []
  );
}
