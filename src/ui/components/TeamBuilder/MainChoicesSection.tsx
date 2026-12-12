import { RosterName, type Team } from "../../../types/Team";
import { getAvailableRosterNames } from "../../../data/RosterTemplates";
import { Field, Section } from "../componentWarehouse/HudKit";
import { SevensRulesetSelect } from "../common/SevensRulesetSelector";
import { AdvancementModeSelector } from "./AdvancementModePanel";
import { DraftGameType } from "./DraftGameType";
import { withDraftGameType } from "../../../game/rules/gameTypeChange";
import { teamGameType } from "../../../game/rules/draftRules";

interface Props {
  team: Team;
  selectedRace: RosterName;
  active: boolean;
  saving: boolean;
  onRaceChange: (race: RosterName) => void;
  onChange: (team: Team) => void;
}

export function MainChoicesSection({
  team,
  selectedRace,
  active,
  saving,
  onRaceChange,
  onChange,
}: Props) {
  const standard = getAvailableRosterNames();
  const races = standard.includes(selectedRace)
    ? standard
    : [...standard, selectedRace];
  return (
    <Section title="Roster and rules">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Roster">
          <select
            className="hud-field cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            value={selectedRace}
            disabled={active || saving || !!team.club}
            title={rosterLockReason(team, active)}
            onChange={(e) => {
              onRaceChange(e.target.value as RosterName);
            }}
          >
            {races.map((race) => (
              <option key={race} value={race}>
                {race}
              </option>
            ))}
          </select>
        </Field>
        <FormatChoices
          team={team}
          locked={saving || active}
          onChange={onChange}
        />
        {active && !team.club && (
          <p className="text-hud-sm text-hud-dim sm:col-span-3">{rosterLockReason(team, active)}</p>
        )}
        <div className="sm:col-span-3">
          <AdvancementModeSelector team={team} onChange={onChange} />
        </div>
      </div>
    </Section>
  );
}

function rosterLockReason(team: Team, active: boolean): string | undefined {
  if (team.club) return "A club keeps the roster it was founded with";
  return active ? "Active teams cannot change roster type" : undefined;
}

function FormatChoices({
  team,
  locked,
  onChange,
}: {
  team: Team;
  locked: boolean;
  onChange: (team: Team) => void;
}) {
  if (team.club)
    return (
      <p className="self-end text-hud-sm text-hud-dim sm:col-span-2">
        Clubs keep their starting roster. Choose who plays each format under Squads.
      </p>
    );
  const disabled = locked || !!team.activeCompetitionId;
  return (
    <>
      <Field label="Game type">
        <DraftGameType
          value={teamGameType(team)}
          disabled={disabled}
          onChange={(gameType) => {
            onChange(withDraftGameType(team, gameType));
          }}
        />
      </Field>
      {teamGameType(team) === "sevens" && (
        <Field label="Sevens rules">
          <SevensRulesetSelect
            compact
            {...(team.draftRuleset === undefined ? {} : { value: team.draftRuleset })}
            disabled={disabled}
            onChange={(draftRuleset) => {
              onChange({ ...team, draftRuleset });
            }}
          />
        </Field>
      )}
    </>
  );
}
