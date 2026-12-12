import { DIFFICULTIES, type Difficulty } from "../../../simulation/ai/difficulty";
import { calculateTeamValue, type Team } from "../../../types/Team";
import { TeamLineup } from "../common/TeamLineup";
import { choiceKeys } from "../componentWarehouse/choiceKeys";
import type { Opponent } from "./useMatchSetup";
import "./setup.css";

const OPPONENTS: readonly (readonly [Opponent, string])[] = [
  ["human", "Same screen"],
  ["computer", "Versus computer"],
  ["online", "Online"],
];

export function OpponentChoice({
  value,
  onChange,
}: {
  value: Opponent;
  onChange: (opponent: Opponent) => void;
}) {
  const keys = choiceKeys({ ids: OPPONENTS.map(([id]) => id), value, onChange });
  return (
    <div role="radiogroup" aria-label="Opponent" className="mn-opponents">
      {OPPONENTS.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="radio"
          {...keys(id)}
          aria-checked={value === id}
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

export function DifficultyChoice({
  value,
  onChange,
}: {
  value: Difficulty;
  onChange: (difficulty: Difficulty) => void;
}) {
  const keys = choiceKeys({ ids: DIFFICULTIES.map(({ id }) => id), value, onChange });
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
          {...keys(id)}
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
  if (waiting) {
    return (
      <div className="mn-slot mn-waiting">
        <strong>{role}</strong>
        <span>{waiting}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      className="mn-slot mn-anim"
      aria-label={team ? `${role}: ${team.name}. Change team` : `${role}: choose team`}
      onClick={onOpen}
    >
      <span className="mn-squad">
        {team ? (
          <>
            <span className="mn-role">{role}</span>
            <TeamLineup team={team} flip={flip} />
          </>
        ) : (
          <span className="mn-swap">+ Choose {role} team</span>
        )}
      </span>
      <span className="mn-slot-foot">
        <span>
          <strong>{team?.name ?? role}</strong>
          {team && (
            <small>
              {team.rosterName} · {Math.round(calculateTeamValue(team) / 1000)}k
            </small>
          )}
        </span>
        {team && <span className="mn-swap">Change</span>}
      </span>
    </button>
  );
}
