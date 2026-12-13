import { useState } from "react";
import type { Team, TeamColors } from "../../../types/Team";
import { getRosterByRosterName } from "../../../data/RosterTemplates";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { numToHex } from "../TeamManagement/TeamStatsOverview";
import { type ColorSlot, offPalette, paintSlot, TEAM_PALETTE } from "./teamPalette";
import "./colors.css";

const SLOTS: readonly (readonly [ColorSlot, string])[] = [
  ["primary", "Primary"],
  ["secondary", "Secondary"],
];

interface Props {
  team: Team;
  onChange: (colors: TeamColors) => void;
}

function SlotButtons({ colors, slot, onSlot }: { colors: TeamColors; slot: ColorSlot; onSlot: (slot: ColorSlot) => void }) {
  return (
    <div className="mn-color-slots" role="radiogroup" aria-label="Colour to change">
      {SLOTS.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={slot === id}
          data-testid={`color-slot-${id}`}
          className="mn-color-slot"
          onClick={() => {
            onSlot(id);
          }}
        >
          <span className="mn-swatch" style={{ backgroundColor: numToHex(colors[id]) }} />
          {label}
        </button>
      ))}
    </div>
  );
}

export function CustomSwatch({ color, custom, onPick }: { color: number; custom: boolean; onPick: (color: number) => void }) {
  return (
    <label className="mn-swatch mn-swatch-custom" data-custom={custom || undefined} style={custom ? { backgroundColor: numToHex(color) } : undefined} title="Custom colour">
      <input
        type="color"
        aria-label="Custom colour"
        value={numToHex(color)}
        onChange={(event) => {
          onPick(Number.parseInt(event.target.value.slice(1), 16));
        }}
      />
    </label>
  );
}

export function TeamColorPicker({ team, onChange }: Props) {
  const [slot, setSlot] = useState<ColorSlot>("primary");
  const { colors } = team;
  const pick = (color: number) => {
    onChange(paintSlot(colors, slot, color));
  };
  const model = getRosterByRosterName(team.rosterName).playerTemplates[0]?.positionName;
  return (
    <div className="mn-colors">
      <div className="mn-color-head">
        <SlotButtons colors={colors} slot={slot} onSlot={setSlot} />
        <button
          type="button"
          className="mn-color-swap"
          onClick={() => {
            onChange({ primary: colors.secondary, secondary: colors.primary });
          }}
        >
          Swap
        </button>
        {model && (
          <span className="mn-color-preview" aria-hidden>
            <PlayerPortrait rosterName={team.rosterName} positionName={model} colors={colors} size={64} />
          </span>
        )}
      </div>
      <div className="mn-palette" role="group" aria-label={slot === "primary" ? "Primary colour" : "Secondary colour"}>
        {TEAM_PALETTE.map(([color, name]) => (
          <button
            key={color}
            type="button"
            className="mn-swatch"
            aria-label={name}
            aria-pressed={colors[slot] === color}
            title={name}
            style={{ backgroundColor: numToHex(color) }}
            onClick={() => {
              pick(color);
            }}
          />
        ))}
        <CustomSwatch color={colors[slot]} custom={offPalette(colors[slot])} onPick={pick} />
      </div>
    </div>
  );
}
