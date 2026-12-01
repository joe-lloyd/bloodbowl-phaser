import { useEffect, useState } from "react";
import {
  clearMatchSave,
  type MatchSaveDescription,
} from "../../../game/persistence/MatchSaveRepository";
import { venueArtPath } from "../../../game/presentation/matchStyle";
import { type Venue } from "../../../game/variants/pitchLayouts";
import { RosterLineup } from "../common/RosterLineup";
import { HudButton } from "../componentWarehouse/HudKit";

export function VenueArt({ venue }: { venue: Venue }) {
  return (
    <img
      className="mn-venue"
      src={`${venueArtPath(venue)}/card.webp`}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}

function DiscardButton() {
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
        if (armed) clearMatchSave();
        else setArmed(true);
      }}
    >
      {armed ? "Tap again to discard" : "Discard"}
    </HudButton>
  );
}

export function SavedMatchCard({
  save,
  onResume,
}: {
  save: MatchSaveDescription;
  onResume: () => void;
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
        <span className="mn-score-line">
          <RosterLineup roster={save.homeRoster} flip />
          <span className="mn-score">
            {save.homeScore} : {save.awayScore}
            <small>
              Half {save.half} · Turn {save.turn}
            </small>
          </span>
          <RosterLineup roster={save.awayRoster} />
        </span>
        <span className="mn-saved-names">
          <span className="hud-label text-hud-gold">
            {save.againstComputer
              ? "Resume match against the computer"
              : "Resume local match"}
          </span>
          <strong>
            {save.homeTeamName} v {save.awayTeamName}
          </strong>
        </span>
      </button>
      <div className="mn-saved-actions">
        <DiscardButton />
        <HudButton variant="primary" size="lg" onClick={onResume}>
          Resume
        </HudButton>
      </div>
    </section>
  );
}
