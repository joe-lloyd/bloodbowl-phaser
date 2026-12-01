import { gameTypeRules } from "../../../game/variants/gameTypeRules";
import {
  GAME_TYPE_LABELS,
  type GameType,
} from "../../../game/variants/gameTypes";
import type { Venue } from "../../../game/variants/pitchLayouts";
import { DIFFICULTIES, type Difficulty } from "../../../simulation/ai/difficulty";
import { calculateTeamValue, type Team } from "../../../types/Team";
import { RosterLineup } from "../common/RosterLineup";
import { VenuePicker } from "../common/VenuePicker";
import { Title } from "../componentWarehouse/HudTitle";
import { MenuIcon, type MenuIconName } from "../menu/MenuIcon";
import { VenueArt } from "../menu/SavedMatch";
import type { Opponent } from "./useMatchSetup";
import "../menu/cards.css";
import "./setup.css";

export function PitchBanner({
  gameType,
  venue,
  onVenue,
}: {
  gameType: GameType;
  venue: Venue | undefined;
  onVenue: (venue: Venue | undefined) => void;
}) {
  const [first] = gameTypeRules(gameType).venues;
  return (
    <>
      <div className="mn-banner">
        <VenueArt venue={venue ?? first} />
        <Title level="page" as="h1">
          {GAME_TYPE_LABELS[gameType]}
        </Title>
      </div>
      <VenuePicker
        gameType={gameType}
        venue={venue}
        onChange={onVenue}
        disabled={false}
      />
    </>
  );
}

const OPPONENTS: readonly (readonly [Opponent, MenuIconName, string])[] = [
  ["human", "screen", "Same screen"],
  ["computer", "computer", "Versus computer"],
  ["online", "online", "Online"],
];

export function OpponentChoice({
  value,
  onChange,
}: {
  value: Opponent;
  onChange: (opponent: Opponent) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Opponent" className="mn-opponents">
      {OPPONENTS.map(([id, icon, label]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          onClick={() => {
            onChange(id);
          }}
        >
          <MenuIcon name={icon} />
          {label}
        </button>
      ))}
    </div>
  );
}

export function DifficultyChoice({
  value,
  onChange,
}: {
  value: Difficulty;
  onChange: (difficulty: Difficulty) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="How hard the computer plays"
      className="mn-difficulty"
    >
      {DIFFICULTIES.map(({ id, label, detail }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          title={detail}
          onClick={() => {
            onChange(id);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function TeamSlot({
  role,
  team,
  flip = false,
  waiting,
  onOpen,
}: {
  role: string;
  team: Team | null;
  flip?: boolean;
  waiting: string | null;
  onOpen: () => void;
}) {
  if (waiting)
    return (
      <div className="mn-slot mn-empty mn-waiting">
        {role}
        <small>{waiting}</small>
      </div>
    );
  if (!team)
    return (
      <button
        type="button"
        className="mn-slot mn-empty"
        aria-label={`${role}: choose team`}
        onClick={onOpen}
      >
        <span className="mn-ring" aria-hidden="true">
          +
        </span>
        {role}
      </button>
    );
  return (
    <button
      type="button"
      className="mn-slot mn-anim"
      aria-label={`${role}: ${team.name}. Change team`}
      onClick={onOpen}
    >
      <span className="hud-label text-hud-gold">{role}</span>
      <RosterLineup roster={team.rosterName} flip={flip} />
      <span>
        <span className="mn-slot-name">{team.name}</span>
        <span className="mn-slot-meta">
          {team.rosterName} · {Math.round(calculateTeamValue(team) / 1000)}k
        </span>
      </span>
    </button>
  );
}
