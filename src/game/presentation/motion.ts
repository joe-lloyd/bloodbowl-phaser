export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

const BEATS_PER_SECOND = 30;

export function idlePhase(): number {
  return (Math.floor(Math.random() * BEATS_PER_SECOND) * 1000) / BEATS_PER_SECOND;
}
