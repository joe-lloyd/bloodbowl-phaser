import { type ReactNode, useState } from "react";
import type { CompetitionType, TournamentFormat } from "../../../competition/types";
import { fitRounds } from "../../../game/rules/seasonFormat";
import { SEVENS_RULESET_LABELS, type SevensRuleset } from "../../../game/rules/sevensRuleset";
import { GAME_TYPE_LABELS, GAME_TYPES, type GameType, isGameType } from "../../../game/variants/gameTypes";
import type { SeasonFormat } from "../../../types/Team";
import { GameTypeMixPicker, type GameTypeMixPickerProps } from "../common/GameTypeMixPicker";
import { Field, Panel } from "../componentWarehouse/HudKit";

const FORMATS: readonly { id: TournamentFormat; label: string }[] = [
  { id: "single-elimination", label: "Single elimination" },
  { id: "round-robin", label: "Round robin" },
];

export interface CompetitionDetails {
  type: CompetitionType;
  name: string;
  format: TournamentFormat;
  fields: ReactNode;
  modeSwitch: ReactNode;
}

export function NameField({ name, onChange }: { name: string; onChange: (name: string) => void }) {
  return (
    <Field label="Name" className="mn-setup-name">
      <input className="hud-field" value={name} maxLength={60}
        onChange={(event) => { onChange(event.target.value); }} />
    </Field>
  );
}

export function TournamentFormatField({ value, onChange }: {
  value: TournamentFormat;
  onChange: (format: TournamentFormat) => void;
}) {
  return (
    <Field label="Format">
      <select className="hud-field" value={value}
        onChange={(event) => {
          const selected = FORMATS.find(({ id }) => id === event.target.value);
          if (selected) onChange(selected.id);
        }}
      >
        {FORMATS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </Field>
  );
}

export function PitchField({ value, onChange, onMix }: {
  value: GameType | "mixed";
  onChange: (type: GameType) => void;
  onMix?: () => void;
}) {
  return (
    <Field label="Game type">
      <select className="hud-field" aria-label="Game type" value={value}
        onChange={(event) => {
          const game = event.target.value;
          if (isGameType(game)) onChange(game);
          else onMix?.();
        }}
      >
        {GAME_TYPES.map((game) => <option key={game} value={game}>{GAME_TYPE_LABELS[game]}</option>)}
        {onMix && <option value="mixed">Mixed pitches</option>}
      </select>
    </Field>
  );
}

export function LocalPitches(props: Pick<GameTypeMixPickerProps, "scope" | "rounds" | "value" | "onChange">) {
  const [mix, setMix] = useState(false);
  const { value, rounds } = props;
  const draft = value.kind === "order" && value.gameTypes.length < rounds ? fitRounds(value, rounds) : value;
  return (
    <>
      <PitchField
        value={!mix && props.value.kind === "single" ? props.value.gameType : "mixed"}
        onMix={() => { setMix(true); }}
        onChange={(gameType) => {
          setMix(false);
          props.onChange({ kind: "single", gameType }, [gameType]);
        }}
      />
      {mix && (
        <div className="mn-setup-mix">
          <GameTypeMixPicker {...props} value={draft} open={GAME_TYPES} />
        </div>
      )}
    </>
  );
}

function pitches(format: SeasonFormat, ruleset: SevensRuleset) {
  const label = (game: GameType) => game === "sevens" ? SEVENS_RULESET_LABELS[ruleset] : GAME_TYPE_LABELS[game];
  if (format.kind === "single") return label(format.gameType);
  if (format.kind === "random") return `Random each round · ${format.gameTypes.map((game) => label(game)).join(", ")}`;
  return format.gameTypes.map((game, index) => `${String(index + 1)}. ${label(game)}`).join(" · ");
}

export function FormatSummary({ type, format, game, ruleset, title, children }: {
  type: CompetitionType;
  format: TournamentFormat;
  game: SeasonFormat;
  ruleset: SevensRuleset;
  title?: string;
  children: ReactNode;
}) {
  const id = type === "league" ? "round-robin" : format;
  return (
    <Panel as="section" className="mn-setup-summary">
      <h2>{title ?? FORMATS.find((entry) => entry.id === id)?.label}</h2>
      <p className="text-hud-dim">{pitches(game, ruleset)}</p>
      {children}
    </Panel>
  );
}

export function LocalSchedule({ type, format, leagueSize }: {
  type: CompetitionType;
  format: TournamentFormat;
  leagueSize: number;
}) {
  if (type === "league") {
    return <p>Fill to {leagueSize} teams for {leagueSize - 1} matches each, or start with fewer teams.</p>;
  }
  return <p>{format === "single-elimination" ? "One loss ends a team's run." : "Each team plays every opponent once."}</p>;
}
