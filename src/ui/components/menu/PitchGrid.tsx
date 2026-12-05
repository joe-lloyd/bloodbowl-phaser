import { Link } from "react-router-dom";
import { matchTypeRules } from "../../../game/variants/gameTypeRules";
import {
  GAME_TYPES,
  MATCH_TYPE_LABELS,
  type MatchType,
} from "../../../game/variants/gameTypes";
import { cx } from "../componentWarehouse/HudKit";
import { GameTypeBadge } from "../common/GameTypeBadge";
import { VenueArt } from "./SavedMatch";

const PITCH_LINES: Record<MatchType, string> = {
  sevens: "Stadium pitch",
  "gutter-bowl": "Street or sewer",
  "street-bowl": "Between two walls",
  "beach-bowl": "Sand, no casualties",
  deathbowl: "Four teams, two balls",
};

const pitchPath = (type: MatchType) =>
  type === "deathbowl" ? "/deathbowl" : `/select-team?gameType=${type}`;

function PitchCard({ type, big }: { type: MatchType; big: boolean }) {
  return (
    <Link
      to={pitchPath(type)}
      className={cx("mn-pitch", big && "mn-big")}
      data-pitch={type}
      data-testid={`pitch-${type}`}
    >
      {matchTypeRules(type).venues.map((venue) => (
        <VenueArt key={venue} venue={venue} />
      ))}
      <span className="mn-pitch-badge">
        <GameTypeBadge gameType={type} size={28} />
      </span>
      <span className="mn-pitch-name">{MATCH_TYPE_LABELS[type]}</span>
      <span className="mn-pitch-meta">{PITCH_LINES[type]}</span>
    </Link>
  );
}

const MATCH_TYPES: readonly MatchType[] = [...GAME_TYPES, "deathbowl"];

export function PitchGrid() {
  const types = MATCH_TYPES;
  return (
    <nav
      className="mn-pitches"
      aria-label="Pick a pitch"
      data-count={types.length}
    >
      {types.map((type, index) => (
        <PitchCard key={type} type={type} big={index === 0} />
      ))}
    </nav>
  );
}
