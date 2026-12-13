import { type FavouredOfRule, League, type Team, type TeamColors } from "../../../types/Team";
import {
  favouredOfChoices,
  leagueChoices,
  teamFavouredOf,
  teamLeague,
  teamSpecialRules,
} from "../../../game/rules/teamAllegiance";
import { Field, Section } from "../componentWarehouse/HudKit";
import { numToHex } from "../TeamManagement/TeamStatsOverview";
import { TeamColorPicker } from "./TeamColorPicker";
import { EmblemSection } from "./EmblemMaker";

interface Props {
  team: Team;
  active: boolean;
  onChange: (team: Team) => void;
  onColorsChange: (colors: TeamColors) => void;
  onChooseLeague: (league: League) => void;
  onChooseFavouredOf: (alignment: FavouredOfRule) => void;
}

export function TeamDetailsSection({
  team,
  active,
  onChange,
  onColorsChange,
  onChooseLeague,
  onChooseFavouredOf,
}: Props) {
  return (
    <>
    <Section
      title="Team details"
      accent={{ color: numToHex(team.colors.primary) }}
    >
      <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
        <Field label="Team Name" className="sm:col-span-2">
          <input
            type="text"
            data-testid="team-name"
            className="hud-field font-hud-label text-hud-base font-bold uppercase tracking-[0.03em]"
            value={team.name}
            onChange={(e) => {
              onChange({ ...team, name: e.target.value });
            }}
          />
        </Field>
        <Field
          label="League"
          hint={
            leagueChoices(team.rosterName).length > 1 && !active
              ? "Chosen when drafting; fixed once the team has played."
              : undefined
          }
        >
          <select
            data-testid="team-league"
            className="hud-field cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            value={teamLeague(team)}
            disabled={active || leagueChoices(team.rosterName).length < 2}
            onChange={(e) => {
              onChooseLeague(e.target.value as League);
            }}
          >
            {leagueChoices(team.rosterName).map((league) => (
              <option key={league} value={league}>
                {league}
              </option>
            ))}
          </select>
        </Field>
        {favouredOfChoices(team.rosterName).length > 0 && (
          <Field
            label="Favoured of"
            hint={
              active
                ? undefined
                : "Chosen when drafting; it cannot change later."
            }
          >
            <select
              data-testid="team-favoured-of"
              className="hud-field cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              value={teamFavouredOf(team)}
              disabled={active}
              onChange={(e) => {
                onChooseFavouredOf(e.target.value as FavouredOfRule);
              }}
            >
              {favouredOfChoices(team.rosterName).map((alignment) => (
                <option key={alignment} value={alignment}>
                  {alignment.replace("Favoured of ", "")}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="hud-label">Special rules</span>
          <span
            data-testid="team-special-rules"
            className="flex min-h-11 items-center text-hud-sm text-hud-bone"
          >
            {teamSpecialRules(team).join(", ") || "None"}
          </span>
        </div>
        <Field label="Coach">
          <input
            type="text"
            data-testid="team-coach"
            className="hud-field"
            value={team.coachName || ""}
            onChange={(e) => {
              onChange({ ...team, coachName: e.target.value });
            }}
          />
        </Field>
        <Field label="Starting Treasury">
          <input
            type="number"
            step="10000"
            className="hud-field disabled:cursor-not-allowed disabled:opacity-50"
            value={team.startingTreasury}
            disabled={active || team.players.length > 0 || !!team.club}
            onChange={(e) => {
              const newVal = parseInt(e.target.value) || 0;
              onChange({
                ...team,
                startingTreasury: newVal,
                treasury: newVal,
              });
            }}
          />
        </Field>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="hud-label">Team Colors</span>
          <TeamColorPicker team={team} onChange={onColorsChange} />
        </div>
      </div>
    </Section>
    <EmblemSection team={team} onChange={onChange} />
    </>
  );
}
