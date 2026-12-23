import { CORE_FILES, keepRosters } from "../../../boundary/offlineArt";
import {
  missingBytes,
  rosterReady,
  useOnline,
} from "../../hooks/useOfflineArt";
import { useOfflineArt } from "../../hooks/offlineArtState";
import { HudButton, Notice } from "../componentWarehouse/HudKit";

const MEGABYTE = 1_000_000;

function OfflineNotice({ everyTeam }: { everyTeam: boolean }) {
  return (
    <div className="mt-3 max-w-2xl" data-testid="offline-notice">
      <Notice tone="gold" role="status">
        {everyTeam
          ? "You are offline. Players whose animations are not saved on this device stand still."
          : "You are offline and the game is not saved on this device."}
      </Notice>
    </div>
  );
}

export function OfflinePlayPanel({ rosters }: { rosters: readonly string[] }) {
  const art = useOfflineArt();
  const online = useOnline();
  if (!art.worker) return null;
  const everyTeam = art.ready.has(CORE_FILES);
  const missing = rosters.filter((roster) => !rosterReady(art, roster));
  if (!online) return missing.length > 0 && <OfflineNotice everyTeam={everyTeam} />;
  const opening = everyTeam ? "Every team works offline. " : "";
  const megabytes = Math.max(1, Math.round(missingBytes(art, missing) / MEGABYTE));
  return (
    <div
      className="mt-3 flex max-w-2xl flex-wrap items-center gap-3 text-hud-sm text-hud-dim"
      data-testid="offline-play"
    >
      <span>
        {art.progress
          ? `Saving art for offline play… ${String(Math.floor((art.progress.done / art.progress.total) * 100))}%`
          : `${opening}${String(rosters.length - missing.length)} of ${String(rosters.length)} rosters have their animations saved.`}
      </span>
      {missing.length > 0 && !art.progress && (
        <HudButton
          variant="ghost"
          onClick={() => {
            keepRosters(missing);
          }}
        >
          Save all ({megabytes} MB)
        </HudButton>
      )}
    </div>
  );
}
