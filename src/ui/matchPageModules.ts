export const matchPageModules = {
  game: () => import("./pages/GamePage"),
  computer: () => import("./pages/ComputerPlayPage"),
  online: () => import("./pages/OnlinePlayPage"),
  deathbowl: () => import("./pages/DeathbowlPlayPage"),
  kickoff: () => import("./pages/KickoffPlaygroundPage"),
};

const PREFETCH_DELAY_MS = 1500;

function fetchMatchPages(): void {
  for (const load of Object.values(matchPageModules))
    load().catch(() => undefined);
}

export function prefetchMatchPages(): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(fetchMatchPages, {
      timeout: PREFETCH_DELAY_MS * 2,
    });
    return () => {
      cancelIdleCallback(id);
    };
  }
  const timer = setTimeout(fetchMatchPages, PREFETCH_DELAY_MS);
  return () => {
    clearTimeout(timer);
  };
}
