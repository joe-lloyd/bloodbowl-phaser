import { useId, useState } from "react";
import type { Team, TeamColors } from "../../../types/Team";
import { EMBLEM_CHARGES, EMBLEM_PATTERNS, EMBLEM_SHAPES, EMBLEM_SIZES, type EmblemInk, type TeamEmblem } from "../../../types/Emblem";
import { EmblemSvg } from "../common/EmblemSvg";
import { inkColor } from "../common/emblemArt";
import { HudButton, HudTabs, Section } from "../componentWarehouse/HudKit";
import { hudTabId } from "../componentWarehouse/HudPanel";
import { numToHex } from "../TeamManagement/TeamStatsOverview";
import { CustomSwatch } from "./TeamColorPicker";
import { type InkSlot, optionLabel, shuffledEmblem, startingEmblem, withInk } from "./emblemChoices";
import { offPalette, TEAM_PALETTE } from "./teamPalette";
import "./emblem.css";

const PARTS = ["Shape", "Pattern", "Charge", "Colours"] as const;
type Part = (typeof PARTS)[number];

const INK_SLOTS: readonly (readonly [InkSlot, string])[] = [
  ["field", "Field"],
  ["division", "Pattern"],
  ["ink", "Charge"],
  ["trim", "Trim"],
];

const TEAM_INKS = [
  ["primary", "Team primary"],
  ["secondary", "Team secondary"],
] as const;

interface EmblemProps {
  colors: TeamColors;
  emblem: TeamEmblem;
  onEmblem: (emblem: TeamEmblem) => void;
}

interface GridProps<T extends string> {
  label: string;
  options: readonly T[];
  selected: T;
  colors: TeamColors;
  preview: (option: T) => TeamEmblem;
  onPick: (option: T) => void;
}

function OptionGrid<T extends string>({ label, options, selected, colors, preview, onPick }: GridProps<T>) {
  return (
    <div className="mn-emblem-options" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          className="mn-emblem-option"
          aria-pressed={option === selected}
          aria-label={optionLabel(option)}
          title={optionLabel(option)}
          onClick={() => {
            onPick(option);
          }}
        >
          <EmblemSvg emblem={preview(option)} colors={colors} height={52} />
        </button>
      ))}
    </div>
  );
}

function ChargeExtras({ emblem, onEmblem }: Omit<EmblemProps, "colors">) {
  return (
    <div className="mn-emblem-extras">
      <div className="mn-color-slots" role="radiogroup" aria-label="Charge size">
        {EMBLEM_SIZES.map((size) => (
          <button
            key={size}
            type="button"
            role="radio"
            aria-checked={emblem.size === size}
            className="mn-color-slot"
            onClick={() => {
              onEmblem({ ...emblem, size });
            }}
          >
            {optionLabel(size)}
          </button>
        ))}
      </div>
      {emblem.charge === "letters" && (
        <label className="mn-emblem-letters">
          <span className="hud-label">Letters</span>
          <input
            type="text"
            className="hud-field font-hud-label font-bold uppercase"
            maxLength={3}
            value={emblem.letters}
            onChange={(event) => {
              onEmblem({ ...emblem, letters: event.target.value.toUpperCase().slice(0, 3) });
            }}
          />
        </label>
      )}
    </div>
  );
}

function InkSlots({ colors, emblem, slot, onSlot }: Omit<EmblemProps, "onEmblem"> & { slot: InkSlot; onSlot: (slot: InkSlot) => void }) {
  return (
    <div className="mn-color-slots" role="radiogroup" aria-label="Emblem colour to change">
      {INK_SLOTS.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={slot === id}
          className="mn-color-slot"
          onClick={() => {
            onSlot(id);
          }}
        >
          <span className="mn-swatch" style={{ backgroundColor: inkColor(emblem[id], colors) }} />
          {label}
        </button>
      ))}
    </div>
  );
}

function InkSwatches({ colors, current, label, onInk }: { colors: TeamColors; current: EmblemInk; label: string; onInk: (ink: EmblemInk) => void }) {
  return (
    <>
      <div className="mn-color-slots" role="group" aria-label="Team colours">
        {TEAM_INKS.map(([ink, name]) => (
          <button
            key={ink}
            type="button"
            aria-pressed={current === ink}
            className="mn-color-slot"
            onClick={() => {
              onInk(ink);
            }}
          >
            <span className="mn-swatch" style={{ backgroundColor: numToHex(colors[ink]) }} />
            {name}
          </button>
        ))}
      </div>
      <div className="mn-palette" role="group" aria-label={label}>
        {TEAM_PALETTE.map(([color, name]) => (
          <button
            key={color}
            type="button"
            className="mn-swatch"
            aria-label={name}
            aria-pressed={current === color}
            title={name}
            style={{ backgroundColor: numToHex(color) }}
            onClick={() => {
              onInk(color);
            }}
          />
        ))}
        <CustomSwatch
          color={typeof current === "number" ? current : colors[current]}
          custom={typeof current === "number" && offPalette(current)}
          onPick={onInk}
        />
      </div>
    </>
  );
}

function InkPicker({ colors, emblem, onEmblem }: EmblemProps) {
  const [slot, setSlot] = useState<InkSlot>("field");
  const name = INK_SLOTS.find(([id]) => id === slot)?.[1] ?? "Field";
  return (
    <div className="mn-colors">
      <InkSlots colors={colors} emblem={emblem} slot={slot} onSlot={setSlot} />
      <InkSwatches
        colors={colors}
        current={emblem[slot]}
        label={`${name} colour`}
        onInk={(ink) => {
          onEmblem(withInk(emblem, slot, ink));
        }}
      />
    </div>
  );
}

function PartPanel({ part, ...props }: EmblemProps & { part: Part }) {
  const { colors, emblem, onEmblem } = props;
  switch (part) {
    case "Shape":
      return <OptionGrid label="Shape" options={EMBLEM_SHAPES} selected={emblem.shape} colors={colors} preview={(shape) => ({ ...emblem, shape })} onPick={(shape) => { onEmblem({ ...emblem, shape }); }} />;
    case "Pattern":
      return <OptionGrid label="Pattern" options={EMBLEM_PATTERNS} selected={emblem.pattern} colors={colors} preview={(pattern) => ({ ...emblem, pattern, charge: "none" })} onPick={(pattern) => { onEmblem({ ...emblem, pattern }); }} />;
    case "Charge":
      return (
        <>
          <OptionGrid label="Charge" options={EMBLEM_CHARGES} selected={emblem.charge} colors={colors} preview={(charge) => ({ ...emblem, charge, pattern: "plain" })} onPick={(charge) => { onEmblem({ ...emblem, charge }); }} />
          <ChargeExtras emblem={emblem} onEmblem={onEmblem} />
        </>
      );
    case "Colours":
      return <InkPicker {...props} />;
    default: {
      const exhaustive: never = part;
      return exhaustive;
    }
  }
}

export function EmblemSection({ team, onChange }: { team: Team; onChange: (team: Team) => void }) {
  const idBase = useId();
  const [part, setPart] = useState<Part>("Shape");
  const emblem = team.emblem ?? startingEmblem(team.name);
  const onEmblem = (next: TeamEmblem) => {
    onChange({ ...team, emblem: next });
  };
  const actions = (
    <div className="flex gap-2">
      <HudButton size="sm" onClick={() => { onEmblem(shuffledEmblem(emblem, Math.random)); }}>
        Random
      </HudButton>
      {team.emblem && (
        <HudButton
          size="sm"
          variant="ghost"
          onClick={() => {
            const next = { ...team };
            delete next.emblem;
            onChange(next);
          }}
        >
          Reset
        </HudButton>
      )}
    </div>
  );
  return (
    <Section title="Team logo" aside={actions}>
      <div className="mn-emblem-maker">
        <div className="mn-emblem-stage">
          <EmblemSvg emblem={emblem} colors={team.colors} height={168} label={`${team.name} emblem`} />
        </div>
        <div className="min-w-0">
          <HudTabs label="Emblem parts" idBase={idBase} tabs={PARTS.map((id) => ({ id, label: id }))} value={part} onChange={setPart} />
          <div role="tabpanel" id={`${idBase}-panel`} aria-labelledby={hudTabId(idBase, part)} className="mn-emblem-panel">
            <PartPanel part={part} colors={team.colors} emblem={emblem} onEmblem={onEmblem} />
          </div>
        </div>
      </div>
    </Section>
  );
}
