import type { SevensRuleset } from "../../../game/rules/sevensRuleset";
import { SevensRulesetSelector } from "../common/SevensRulesetSelector";
import type { TeamAdvancementMode } from "../../../types/Team";
import { Field, Section } from "../componentWarehouse/HudKit";
import type { ProfileChoice } from "./profileChoice";

const ADVANCEMENT_MODES: readonly { id: TeamAdvancementMode; label: string }[] = [
  { id: "advanced-league", label: "Advanced League" },
  { id: "matched-play", label: "Matched Play" },
  { id: "sevens-skill-selection", label: "Sevens Skill Selection" },
];

export function RosterProfileSection({
  value,
  onChange,
}: {
  value: ProfileChoice;
  onChange: (value: ProfileChoice) => void;
}) {
  return (
    <Section title="Roster rule profile">
      <label className="flex items-start gap-3 font-hud-body text-hud-base text-hud-bone">
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(event) => {
            onChange({ ...value, enabled: event.target.checked });
          }}
          className="hud-check mt-0.5"
        />
        Set a draft budget and advancement mode for all entrants.
      </label>
      {value.enabled && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Field label="Advancement mode">
            <select
              value={value.advancementMode}
              onChange={(event) => {
                const mode = ADVANCEMENT_MODES.find((option) => option.id === event.target.value);
                if (mode) onChange({ ...value, advancementMode: mode.id });
              }}
              className="hud-field"
            >
              {ADVANCEMENT_MODES.map((mode) => (
                <option key={mode.id} value={mode.id}>
                  {mode.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Draft budget (gold)">
            <input
              type="number"
              step={10_000}
              value={value.draftBudget}
              onChange={(event) => {
                onChange({ ...value, draftBudget: Number(event.target.value) || 0 });
              }}
              className="hud-field"
            />
          </Field>
        </div>
      )}
    </Section>
  );
}

export function RosterProfileSummary({ value }: { value: ProfileChoice }) {
  if (!value.enabled) return <p>No extra roster requirements</p>;
  const mode = ADVANCEMENT_MODES.find(({ id }) => id === value.advancementMode);
  return <p>{mode?.label} · {value.draftBudget.toLocaleString("en-GB")} gold</p>;
}

export function CompetitionRulesStep({ sevens, ruleset, onRuleset, profile, onProfile }: {
  sevens: boolean;
  ruleset: SevensRuleset;
  onRuleset: (value: SevensRuleset) => void;
  profile: ProfileChoice;
  onProfile: (value: ProfileChoice) => void;
}) {
  return (
    <div className="mn-setup-rules">
      {sevens && (
        <Section title="Sevens">
          <SevensRulesetSelector compact value={ruleset} onChange={onRuleset} />
        </Section>
      )}
      <RosterProfileSection value={profile} onChange={onProfile} />
    </div>
  );
}
