import { askForOfflineCopy, checkForUpdates, CORE_FILES, type OfflineArt } from "../../../boundary/offlineArt";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useOfflineArt } from "../../hooks/offlineArtState";
import { HudButton } from "../componentWarehouse/HudKit";

export function CareerMotion() {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  return (
    <span>
      {reduced
        ? "Career animations are off because this device requests reduced motion."
        : "Career animations are on."}
    </span>
  );
}

function updateStatus(art: OfflineArt, build: string): string {
  if (!art.worker) return "Offline storage unavailable.";
  if (art.checking) {
    if (!art.progress) return "Checking for updates…";
    const percent = Math.floor(100 * art.progress.done / art.progress.total);
    return `Checking offline files… ${String(percent)}%`;
  }
  if (!art.savedBuild) return "Couldn’t verify the offline copy. Check your connection and free space.";
  if (art.savedBuild !== build) return art.reachable
    ? `Update saved. Reload to use build ${art.savedBuild}.`
    : `Build ${art.savedBuild} saved offline. Connect to check for updates.`;
  if (!art.ready.has(CORE_FILES)) return art.reachable ? "Game is up to date." : "Connect to check for updates.";
  return art.reachable
    ? "Game and Career scenes are up to date and saved offline."
    : "Game and Career scenes saved offline. Connect to check for updates.";
}

const MEGABYTE = 1_000_000;

function OfflineCopy({ art }: { art: OfflineArt }) {
  if (!art.savedBuild || art.checking || !art.reachable || art.ready.has(CORE_FILES)) return null;
  return (
    <HudButton variant="ghost" onClick={askForOfflineCopy}>
      Save for offline play ({Math.round((art.bytes[CORE_FILES] ?? 0) / MEGABYTE)} MB)
    </HudButton>
  );
}

export function GameUpdates() {
  const art = useOfflineArt();
  const build = document.documentElement.dataset["build"];
  const reload = art.reachable && !art.checking && art.savedBuild && art.savedBuild !== build;
  return (
    <div className="grid gap-2 text-hud-sm text-hud-bone">
      {build && <>
        <strong className="text-hud-gold">Game build {build}</strong>
        <span role="status">{updateStatus(art, build)}</span>
        {art.worker && (reload
          ? <HudButton variant="selected" onClick={() => { location.reload(); }}>Reload game</HudButton>
          : <HudButton disabled={art.checking} onClick={checkForUpdates}>Check for updates</HudButton>)}
        <OfflineCopy art={art} />
      </>}
      <CareerMotion />
    </div>
  );
}
