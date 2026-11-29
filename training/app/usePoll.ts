import { useEffect } from "react";

const EVERY_MS = 5000;

export function usePoll(reload: () => void, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(reload, EVERY_MS);
    return () => {
      clearInterval(timer);
    };
  }, [reload, active]);
}
