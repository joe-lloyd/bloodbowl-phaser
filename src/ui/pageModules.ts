import { accountSync } from "../accountSync";
import { usesRustEngine } from "../rust/engineSwitch";
import { whenIdle } from "./whenIdle";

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

function fetchPages(): void {
  if (import.meta.env.DEV && !usesRustEngine()) void import("./pages/PhaserGamePage").catch(() => undefined);
  for (const load of [menuPages, ...Object.values(matchPageModules)])
    load().catch(() => undefined);
}

export function prefetchPages(): () => void {
  return whenIdle(fetchPages);
}
