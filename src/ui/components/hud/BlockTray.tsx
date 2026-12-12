import type { EventBus } from "../../../services/EventBus";
import { GameEventNames } from "../../../types/events";
import { trayValues, type Queued } from "./diceTrayController";

export function BlockDieMark({ roll }: { roll: Queued | null }) {
  if (!roll?.settled || !roll.block || roll.failed !== undefined) return null;
  const { chosen, block } = roll;
  if (chosen === undefined || chosen < 0) return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 grid"
      style={{
        gridTemplateColumns: `repeat(${String(block.length)}, minmax(0, 1fr))`,
      }}
      aria-hidden="true"
    >
      {block.map((_, index) => (
        <div key={index} className="block-die-cell">
          {index === chosen && <span className="block-die-mark">✓</span>}
        </div>
      ))}
    </div>
  );
}

export function FlatDice({
  roll,
  color,
  eventBus,
}: {
  roll: Queued;
  color?: string;
  eventBus: EventBus;
}) {
  const face =
    "flex min-w-0 phone:px-1 phone:py-1 phone:text-hud-xs items-center justify-center rounded-hud border-2 px-2 py-3 font-hud-label text-hud-lg font-bold text-hud-bone";
  return (
    <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-center gap-3 phone:gap-1 bg-hud-ink px-3">
      <div className="flex justify-center gap-2 phone:gap-1">
        {roll.labels
          ? roll.labels.map((label, index) => (
              <button
                key={index}
                type="button"
                data-flat-die
                disabled={roll.chosen !== undefined}
                onClick={() => {
                  eventBus.emit(GameEventNames.UI_BlockDieClicked, { index });
                }}
                className={`${face} ${
                  roll.chosen === undefined || roll.chosen === index
                    ? ""
                    : "opacity-40"
                } ${roll.chosen === index ? "ring-2 ring-hud-gold" : ""}`}
                style={{ borderColor: color }}
              >
                {label}
              </button>
            ))
          : trayValues(roll).map((value, index) => (
              <span
                key={index}
                data-flat-die
                className={face}
                style={{ borderColor: color }}
              >
                {value}
              </span>
            ))}
      </div>
      <p
        {...(roll.failed === undefined ? {} : { title: roll.failed })}
        className="max-w-full truncate text-hud-xs text-hud-dim"
      >
        3D dice unavailable: {roll.failed}
      </p>
    </div>
  );
}
