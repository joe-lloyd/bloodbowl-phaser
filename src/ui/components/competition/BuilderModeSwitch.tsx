import { type RefObject } from "react";
import { choiceKeys } from "../componentWarehouse/choiceKeys";
import { HudButton } from "../componentWarehouse/HudKit";

export type BuilderMode = "local" | "online";

const MODES = [
  { id: "local", label: "Your teams" },
  { id: "online", label: "Online sign-ups" },
] as const;

export function BuilderModeSwitch({ mode, onChange, selected }: {
  mode: BuilderMode;
  onChange: (mode: BuilderMode) => void;
  selected: RefObject<HTMLButtonElement | null>;
}) {
  const keys = choiceKeys({ ids: MODES.map(({ id }) => id), value: mode, onChange });
  return (
    <div role="radiogroup" aria-label="Who plays" className="mn-setup-mode">
      {MODES.map(({ id, label }) => (
        <HudButton
          key={id}
          ref={id === mode ? selected : undefined}
          role="radio"
          aria-checked={mode === id}
          {...keys(id)}
          onClick={() => { onChange(id); }}
        >
          {mode === id && <span aria-hidden="true">✓</span>}
          {label}
        </HudButton>
      ))}
    </div>
  );
}
