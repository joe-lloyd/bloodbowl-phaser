import { Link } from "react-router-dom";
import { matchTypeRules } from "../../../game/variants/gameTypeRules";
import {
  GAME_TYPE_LABELS,
  GAME_TYPES,
  type MatchType,
} from "../../../game/variants/gameTypes";
import { Chip, cx } from "../componentWarehouse/HudKit";
import { VenueArt } from "./SavedMatch";

const PITCH_LINES: Record<MatchType, string> = {
  sevens: "Stadium pitch",
  "gutter-bowl": "Street or sewer",
  "street-bowl": "Between two walls",
  "beach-bowl": "Sand, no casualties",
  deathbowl: "Four teams, two balls",
};

const pitchName = (type: MatchType) =>
  type === "deathbowl" ? "Deathbowl" : GAME_TYPE_LABELS[type];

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
      {type === "deathbowl" && (
        <Chip tone="blood" className="mn-pitch-tag">
          4 coaches
        </Chip>
      )}
      <span className="mn-pitch-name">{pitchName(type)}</span>
      <span className="mn-pitch-meta">{PITCH_LINES[type]}</span>
    </Link>
  );
}

export function PitchGrid({ deathbowl }: { deathbowl: boolean }) {
  const types: readonly MatchType[] = deathbowl
    ? [...GAME_TYPES, "deathbowl"]
    : GAME_TYPES;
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
