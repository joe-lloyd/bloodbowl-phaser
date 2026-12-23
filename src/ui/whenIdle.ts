const LATEST_MS = 3000;
const WITHOUT_IDLE_MS = 1500;

export function whenIdle(work: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(work, { timeout: LATEST_MS });
    return () => {
      cancelIdleCallback(id);
    };
  }
  const timer = setTimeout(work, WITHOUT_IDLE_MS);
  return () => {
    clearTimeout(timer);
  };
}
