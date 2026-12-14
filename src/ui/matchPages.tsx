import { lazy, type ReactNode, Suspense } from "react";
import { matchPageModules as load } from "./matchPageModules";

export const LazyGamePage = lazy(() =>
  load.game().then((m) => ({ default: m.GamePage }))
);
export const LazyComputerPlayPage = lazy(() =>
  load.computer().then((m) => ({ default: m.ComputerPlayPage }))
);
export const LazyOnlinePlayPage = lazy(() =>
  load.online().then((m) => ({ default: m.OnlinePlayPage }))
);
export const LazyDeathbowlPlayPage = lazy(() =>
  load.deathbowl().then((m) => ({ default: m.DeathbowlPlayPage }))
);
export const LazyKickoffPlaygroundPage = lazy(() =>
  load.kickoff().then((m) => ({ default: m.KickoffPlaygroundPage }))
);

export function MatchPage({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-black" />}>
      {children}
    </Suspense>
  );
}
