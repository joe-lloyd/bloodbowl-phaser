import { DIFFICULTIES, type Difficulty } from "../../../simulation/ai/difficulty";
import { ChoiceText } from "../componentWarehouse/HudTitle";
import { choiceKeys } from "../componentWarehouse/choiceKeys";
import { cx, hudButtonClass, hudChoiceClass } from "../componentWarehouse/HudKit";

const SUMMARY: Record<Difficulty, string> = {
  standard: "Sometimes picks a close second choice.",
  hard: "Tries out plays and dice choices before deciding.",
  legend: "Tests more outcomes and takes longer to decide.",
};

export function DifficultyPicker({
  value,
  onChange,
  compact = false,
}: {
  compact?: boolean;
  value: Difficulty;
  onChange: (value: Difficulty) => void;
}) {
  const keys = choiceKeys({ ids: DIFFICULTIES.map(({ id }) => id), value, onChange });
  return (
    <>
      {!compact && <p className="hud-label mb-2 mt-5">How hard the computer plays</p>}
      <div
        role="radiogroup"
        aria-label="How hard the computer plays"
        className="grid max-w-2xl grid-cols-3 gap-2"
      >
        {DIFFICULTIES.map(({ id, label, detail }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={value === id}
            {...keys(id)}
            aria-label={compact ? label : undefined}
            className={compact
              ? hudButtonClass(value === id ? "selected" : "secondary")
              : cx(hudChoiceClass(value === id), "px-4 py-3 text-left")}
            onClick={() => {
              onChange(id);
            }}
          >
            {compact ? label : <ChoiceText title={label} detail={detail} />}
          </button>
        ))}
      </div>
      {compact && <p className="mt-3 text-hud-sm text-hud-dim">{SUMMARY[value]}</p>}
    </>
  );
}
