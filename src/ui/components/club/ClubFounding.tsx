import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { RosterName } from "../../../types/Team";
import { foundClub } from "../../../game/rules/club";
import { draftRulesFor } from "../../../game/rules/draftRules";
import { DEFAULT_GAME_TYPE } from "../../../game/variants/gameTypes";
import { saveTeam } from "../../../game/managers/TeamManager";
import { errorText } from "../../errorText";
import { HudButton, Notice, PageShell } from "../componentWarehouse/HudKit";
import { LibraryDialog } from "../menu/LibraryDialog";
import { LibraryHeader } from "../menu/TeamCard";
import { RosterPicker } from "../TeamBuilder/RosterPicker";
import { formatGold } from "../TeamManagement/TeamStatsOverview";

const budget = formatGold(draftRulesFor(DEFAULT_GAME_TYPE).budget);

function ConfirmClub({
  name,
  roster,
  onDismiss,
}: {
  name: string;
  roster: RosterName;
  onDismiss: () => void;
}) {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const onPage = useRef(true);
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
    };
  }, []);

  const found = async () => {
    setSaving(true);
    const club = foundClub(name, roster);
    try {
      await saveTeam(club);
      if (onPage.current)
        await navigate(`/build-team/${club.id}?returnTo=/clubs/${club.id}`);
    } catch (cause) {
      setError(`The club could not be saved. ${errorText(cause)}`);
      setSaving(false);
    }
  };

  return (
    <LibraryDialog
      label="Found a club"
      onDismiss={() => {
        if (!saving) onDismiss();
      }}
    >
      <h2>{name}</h2>
      <p className="my-3">{roster} · {budget} Sevens budget</p>
      <p>
        You can’t change the roster after founding the club. Players keep their
        skills and injuries across formats. Deaths are permanent.
      </p>
      {error && <Notice tone="bad" role="alert" className="mt-4">{error}</Notice>}
      <div className="mt-5 flex flex-wrap justify-between gap-2">
        <HudButton disabled={saving} onClick={onDismiss}>Go back</HudButton>
        <HudButton variant="primary" disabled={saving} onClick={() => void found()}>
          {saving ? "Saving…" : "Found club"}
        </HudButton>
      </div>
    </LibraryDialog>
  );
}

export function ClubFounding() {
  const navigate = useNavigate();
  const [name, setName] = useState("New Club");
  const [roster, setRoster] = useState<RosterName | null>(null);
  return (
    <PageShell className="mn-library mn-roster-picker">
      <LibraryHeader title="Found a club">
        <input
          aria-label="Club name"
          className="hud-field mn-club-name"
          value={name}
          maxLength={40}
          placeholder="Club name"
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </LibraryHeader>
      <RosterPicker
        hint={`${budget} budget · One career across formats`}
        onCancel={() => void navigate("/clubs")}
        onChoose={setRoster}
      />
      {roster && (
        <ConfirmClub
          name={name.trim() || "New Club"}
          roster={roster}
          onDismiss={() => {
            setRoster(null);
          }}
        />
      )}
    </PageShell>
  );
}
