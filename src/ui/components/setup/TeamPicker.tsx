import { useEffect, useState } from "react";
import { calculateTeamValue, type Team } from "../../../types/Team";
import { RosterLineup } from "../common/RosterLineup";
import { Chip, HudButton } from "../componentWarehouse/HudKit";
import { Title } from "../componentWarehouse/HudTitle";
import { matchesFilter } from "./teamIssues";
import "../menu/cards.css";
import "./setup.css";

export interface PickerProps {
  title: string;
  slot: 1 | 2;
  teams: Team[];
  selected: Team | null;
  issues: (team: Team) => string[];
  chip: (team: Team) => string;
  onPick: (team: Team) => void;
  onClose: () => void;
  random?: (candidates: Team[]) => void;
}

function PickCard({
  team,
  picked,
  issues,
  chip,
  onPick,
}: {
  team: Team;
  picked: boolean;
  issues: string[];
  chip: string;
  onPick: () => void;
}) {
  const value = Math.round(calculateTeamValue(team) / 1000);
  return (
    <button
      type="button"
      className="mn-tcard mn-anim mn-pick"
      aria-pressed={picked}
      disabled={issues.length > 0}
      title={issues.length > 0 ? issues.join("; ") : undefined}
      onClick={onPick}
    >
      <span className="mn-turf">
        <RosterLineup roster={team.rosterName} />
      </span>
      <span className="mn-tcard-body">
        <span className="mn-tcard-name">{team.name}</span>
        <span className="mn-tcard-meta">
          {team.rosterName} · {value}k
        </span>
        {issues.length > 0 && (
          <span className="mn-tcard-chips">
            <Chip tone="blood">{chip}</Chip>
          </span>
        )}
      </span>
    </button>
  );
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("keydown", close);
    };
  }, [onClose]);
}

function PickerTools({
  props,
  filter,
  onFilter,
  shown,
}: {
  props: PickerProps;
  filter: string;
  onFilter: (value: string) => void;
  shown: Team[];
}) {
  const { random } = props;
  const candidates = shown.filter(
    (team) => team.id !== props.selected?.id && props.issues(team).length === 0
  );
  return (
    <div className="mn-sheet-tools">
      <input
        type="text"
        value={filter}
        autoFocus
        onChange={(event) => {
          onFilter(event.target.value);
        }}
        placeholder="Search team or roster..."
        aria-label={`Filter Player ${String(props.slot)} teams`}
        className="hud-field min-w-0 flex-1"
      />
      {random && (
        <HudButton
          disabled={candidates.length === 0}
          title="Pick a random opponent from this list"
          onClick={() => {
            random(candidates);
          }}
        >
          Random
        </HudButton>
      )}
    </div>
  );
}

export function TeamPicker(props: PickerProps) {
  const [filter, setFilter] = useState("");
  useEscape(props.onClose);
  const shown = props.teams.filter((team) => matchesFilter(team, filter));
  return (
    <div className="mn-scrim" onClick={props.onClose}>
      <section
        className="mn-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
        data-testid={`team-column-${String(props.slot)}`}
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <header className="mn-sheet-head">
          <Title level="card" as="h2" className="flex-1">
            {props.title}
          </Title>
          <HudButton variant="ghost" size="sm" onClick={props.onClose}>
            Close
          </HudButton>
        </header>
        <PickerTools
          props={props}
          filter={filter}
          onFilter={setFilter}
          shown={shown}
        />
        <div className="mn-sheet-body">
          {shown.length === 0 ? (
            <p className="py-6 text-center text-hud-sm text-hud-mute">
              {filter
                ? `No teams match "${filter}".`
                : "No saved teams yet. Build one in Teams."}
            </p>
          ) : (
            <div className="mn-grid">
              {shown.map((team) => (
                <PickCard
                  key={team.id}
                  team={team}
                  picked={props.selected?.id === team.id}
                  issues={props.issues(team)}
                  chip={props.chip(team)}
                  onPick={() => {
                    props.onPick(team);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
