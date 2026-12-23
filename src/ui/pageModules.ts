import { accountSync } from "../accountSync";

export const matchPageModules = {
  game: () => import("./pages/GamePage"),
  computer: () => import("./pages/ComputerPlayPage"),
  online: () => import("./pages/OnlinePlayPage"),
  deathbowl: () => import("./pages/DeathbowlPlayPage"),
  kickoff: () => import("./pages/KickoffPlaygroundPage"),
};

export async function menuPages() {
  const [pages] = await Promise.all([import("./MenuPages"), accountSync()]);
  return pages;
}

const PREFETCH_DELAY_MS = 1500;

function fetchPages(): void {
  for (const load of [menuPages, ...Object.values(matchPageModules)])
    load().catch(() => undefined);
}

export function prefetchPages(): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(fetchPages, {
      timeout: PREFETCH_DELAY_MS * 2,
    });
    return () => {
      cancelIdleCallback(id);
    };
  }
  const timer = setTimeout(fetchPages, PREFETCH_DELAY_MS);
  return () => {
    clearTimeout(timer);
  };
}
