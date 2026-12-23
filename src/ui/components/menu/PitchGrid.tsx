import { Link } from "react-router-dom";
import { matchTypeRules } from "../../../game/variants/gameTypeRules";
import {
  GAME_TYPES,
  MATCH_TYPE_LABELS,
  type MatchType,
} from "../../../game/variants/gameTypes";
import { cx } from "../componentWarehouse/HudKit";
import { VenueArt } from "./VenueArt";

const PITCH_LINES: Record<MatchType, string> = {
  sevens: "Stadium pitch",
  "gutter-bowl": "Street or sewer",
  "street-bowl": "Between two walls",
  "beach-bowl": "Sand, no casualties",
  deathbowl: "Four teams, two balls",
};

const pitchPath = (type: MatchType) =>
  type === "deathbowl" ? "/deathbowl" : `/select-team?gameType=${type}`;

function PitchCard({ type, big = false }: { type: MatchType; big?: boolean }) {
  return (
    <Link
      to={pitchPath(type)}
      className={cx("mn-pitch", big && "mn-big")}
      data-pitch={type}
      data-testid={`pitch-${type}`}
    >
      {matchTypeRules(type).venues.map((venue) => (
        <VenueArt key={venue} venue={venue} first={big} />
      ))}
      <span className="mn-pitch-name">{MATCH_TYPE_LABELS[type]}</span>
      {big ? (
        <span className="mn-pick-teams">Pick teams →</span>
      ) : (
        <span className="mn-pitch-meta">{PITCH_LINES[type]}</span>
      )}
    </Link>
  );
}

const MATCH_TYPES: readonly MatchType[] = [...GAME_TYPES, "deathbowl"];

export function NewMatchGrid() {
  return (
    <nav className="mn-new-grid" aria-label="Pick a pitch">
      {MATCH_TYPES.map((type) => <PitchCard key={type} type={type} />)}
    </nav>
  );
}

export function PitchGrid({ children }: { children: React.ReactNode }) {
  return (
    <section className="mn-pitches" aria-label="Pick a pitch">
      <PitchCard type="sevens" big />
      <div className="mn-other">
        {children}
        <div className="mn-small-pitches">
          {MATCH_TYPES.filter((type) => type !== "sevens").map((type) => (
            <PitchCard key={type} type={type} />
          ))}
        </div>
      </div>
    </section>
  );
}
