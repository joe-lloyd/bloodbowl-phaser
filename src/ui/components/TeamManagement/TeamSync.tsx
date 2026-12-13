import { useSyncExternalStore } from "react";
import {
  type TeamConflict,
  type TeamSyncStatus,
  getTeamSyncStatus,
  subscribeTeamSyncStatus,
} from "../../../firebase/teamSyncStatus";
import {
  keepThisDeviceTeam,
  syncTeamsNow,
  takeOtherDeviceTeam,
} from "../../../firebase/cloudTeamRepository";
import { HudButton, Notice } from "../componentWarehouse/HudKit";

function changes(count: number): string {
  return count === 1 ? "1 change" : `${String(count)} changes`;
}

function syncedTime(syncedAt: number): string {
  return new Date(syncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function summary(status: TeamSyncStatus): string {
  if (status.waiting > 0) {
    return status.offline
      ? `${changes(status.waiting)} saved on this device. They upload when you are back online.`
      : `${changes(status.waiting)} saved on this device, waiting to upload.`;
  }
  if (status.syncing) return "Syncing your teams…";
  if (status.offline) return "Offline. Your teams are saved on this device.";
  if (status.syncedAt === null) return "Your teams are saved to your account.";
  return `Teams synced with your account at ${syncedTime(status.syncedAt)}.`;
}

function detail(status: TeamSyncStatus): string | null {
  if (status.waiting > 0) return `${changes(status.waiting)} waiting`;
  if (status.offline) return "Offline";
  if (status.syncedAt === null || status.syncing) return null;
  return syncedTime(status.syncedAt);
}

function ConflictNotice({ conflict }: { conflict: TeamConflict }) {
  const { id, name, deletedElsewhere } = conflict;
  return (
    <Notice tone="gold" role="alert" title={name}>
      <p>
        {deletedElsewhere
          ? "This team was deleted on another device while this one had changes to upload."
          : "This team changed on another device while this one had changes to upload."}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <HudButton
          onClick={() => {
            void keepThisDeviceTeam(id);
          }}
        >
          {deletedElsewhere ? "Keep the team" : "Keep this device's version"}
        </HudButton>
        <HudButton
          variant="ghost"
          onClick={() => {
            takeOtherDeviceTeam(id);
          }}
        >
          {deletedElsewhere ? "Delete it here too" : "Use the other device's version"}
        </HudButton>
      </div>
    </Notice>
  );
}

export function TeamSyncButton() {
  const status = useSyncExternalStore(subscribeTeamSyncStatus, getTeamSyncStatus);
  if (!status) return null;
  const note = detail(status);
  return (
    <>
      <HudButton
        variant="ghost"
        className="mn-sync"
        data-testid="team-sync"
        title={summary(status)}
        disabled={status.syncing || status.offline}
        onClick={() => {
          void syncTeamsNow();
        }}
      >
        <span>{status.syncing ? "Syncing…" : "Sync now"}</span>
        {note && <span className="mn-sync-note">{note}</span>}
      </HudButton>
      <span role="status" className="sr-only">{summary(status)}</span>
    </>
  );
}

export function TeamSyncConflicts() {
  const status = useSyncExternalStore(subscribeTeamSyncStatus, getTeamSyncStatus);
  if (!status || status.conflicts.length === 0) return null;
  return (
    <section aria-label="Team sync conflicts" className="mb-6 flex max-w-3xl flex-col gap-3">
      {status.conflicts.map((conflict) => (
        <ConflictNotice key={conflict.id} conflict={conflict} />
      ))}
    </section>
  );
}
