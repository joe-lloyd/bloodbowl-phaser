import {
  type GameType,
  GAME_TYPES,
  GAME_TYPE_LABELS,
  readGameType,
} from "../../../game/variants/gameTypes";

export function DraftGameType({
  value,
  onChange,
  disabled = false,
}: {
  value: GameType;
  onChange: (gameType: GameType) => void;
  disabled?: boolean;
}) {
  return (
    <select
      className="hud-field"
      aria-label="Game type"
      value={value}
      disabled={disabled}
      onChange={(event) => {
        onChange(readGameType(event.target.value));
      }}
    >
      {GAME_TYPES.map((type) => (
        <option key={type} value={type}>{GAME_TYPE_LABELS[type]}</option>
      ))}
    </select>
  );
}
