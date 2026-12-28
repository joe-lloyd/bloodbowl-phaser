import { useEffect, useState } from "react";
import type { MatchSaveDescription } from "../../../game/persistence/MatchSaveRepository";
import { RosterLineup } from "../common/RosterLineup";
import { HudButton } from "../componentWarehouse/HudKit";
import { VenueArt } from "./VenueArt";

const SAVED_AT = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function DiscardButton({ onDiscard }: { onDiscard: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => {
      setArmed(false);
    }, 4000);
    return () => {
      clearTimeout(id);
    };
  }, [armed]);
  return (
    <HudButton
      variant="ghost"
      size="sm"
      onClick={() => {
        if (armed) onDiscard();
        else setArmed(true);
      }}
    >
      {armed ? "Confirm discard" : "Discard"}
    </HudButton>
  );
}

export default function SavedMatchCard({
  save,
  oneOfTwo,
  onResume,
  onDiscard,
}: {
  save: MatchSaveDescription;
  oneOfTwo: boolean;
  onResume: () => void;
  onDiscard: () => void;
}) {
  return (
    <section className="mn-saved mn-live-art" aria-label="Saved match">
      <VenueArt venue={save.venue} />
      <button
        type="button"
        className="mn-saved-copy"
        onClick={onResume}
        data-testid="resume-local-match"
      >
        <span className="mn-saved-team">
          <RosterLineup roster={save.homeRoster} flip animate />
          <strong>{save.homeTeamName}</strong>
        </span>
        <span className="mn-score">
          <small>Half {save.half} · Turn {save.turn}</small>
          {save.homeScore} : {save.awayScore}
          <small>{save.againstComputer ? "vs computer" : "Local match"}</small>
          {oneOfTwo && <small>{SAVED_AT.format(save.savedAt)}</small>}
        </span>
        <span className="mn-saved-team">
          <RosterLineup roster={save.awayRoster} animate />
          <strong>{save.awayTeamName}</strong>
        </span>
        <span className="sr-only">
          {save.againstComputer
            ? "Resume match against the computer"
            : "Resume local match"}
        </span>
      </button>
      <div className="mn-saved-actions">
        <details>
          <summary aria-label="Saved match options">•••</summary>
          <DiscardButton onDiscard={onDiscard} />
        </details>
        <HudButton variant="primary" onClick={onResume}>
          Resume →
        </HudButton>
      </div>
    </section>
  );
}
