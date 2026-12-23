import { useState, useSyncExternalStore } from "react";
import {
  conflictName,
  conflictedKeys,
  keepDeviceCopy,
  subscribeDeviceCopies,
  takeAccountCopy,
} from "../../../competition/deviceCopies";
import { errorText } from "../../errorText";
import { HudButton, Notice } from "../componentWarehouse/HudKit";

type Choice = (key: string) => Promise<unknown>;

function Conflict({ competitionKey }: { competitionKey: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choose = (choice: Choice) => {
    setBusy(true);
    choice(competitionKey).then(
      () => {
        location.reload();
      },
      (reason: unknown) => {
        setError(errorText(reason));
        setBusy(false);
      }
    );
  };
  return (
    <Notice tone="gold" role="alert" className="mb-3">
      {conflictName(competitionKey)} changed on another device while this one was offline.
      <div className="mt-2 flex flex-wrap gap-2">
        <HudButton disabled={busy} onClick={() => { choose(keepDeviceCopy); }}>
          Keep this device’s copy
        </HudButton>
        <HudButton variant="ghost" disabled={busy} onClick={() => { choose(takeAccountCopy); }}>
          Use the other device’s copy
        </HudButton>
      </div>
      {error && <p className="mt-2 text-hud-bad-soft">{error}</p>}
    </Notice>
  );
}

export default function CompetitionConflicts() {
  const keys = useSyncExternalStore(subscribeDeviceCopies, conflictedKeys);
  if (!keys) return null;
  return (
    <div data-testid="competition-conflicts">
      {keys.split("|").map((key) => (
        <Conflict key={key} competitionKey={key} />
      ))}
    </div>
  );
}
