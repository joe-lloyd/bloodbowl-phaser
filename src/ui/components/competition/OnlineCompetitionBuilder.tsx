import { useState } from "react";
import { openOnlineCompetition } from "../../../competition/online";
import { checkTeamCompatibility } from "../../../competition/rosterRules";
import type { CompetitionType, ComputerGames } from "../../../competition/types";
import { draftRulesFor } from "../../../game/rules/draftRules";
import { DEFAULT_SEVENS_RULESET, type SevensRuleset } from "../../../game/rules/sevensRuleset";
import { DEFAULT_GAME_TYPE, type GameType } from "../../../game/variants/gameTypes";
import { DIFFICULTIES, type Difficulty } from "../../../simulation/ai/difficulty";
import type { Team } from "../../../types/Team";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import { Field, Notice, Panel, Section } from "../componentWarehouse/HudKit";
import { TeamArt } from "../menu/TeamCard";
import { type CompetitionDetails, FormatSummary, PitchField } from "./CompetitionFormat";
import { CompetitionSteps } from "./CompetitionSteps";
import { DifficultyPicker } from "./DifficultyPicker";
import { DEFAULT_PROFILE_CHOICE, type ProfileChoice, profileFrom } from "./profileChoice";
import { CompetitionRulesStep, RosterProfileSummary } from "./RosterProfileSection";

const PLACES: Record<CompetitionType, readonly number[]> = {
  league: [4, 6, 8, 10, 12, 16],
  tournament: [4, 8, 16],
};

const PACES: readonly { days: number; label: string }[] = [
  { days: 1, label: "A round every day" },
  { days: 3.5, label: "Two rounds a week" },
  { days: 7, label: "One round a week" },
  { days: 14, label: "One round every two weeks" },
];

interface Settings {
  ruleset: SevensRuleset;
  gameType: GameType;
  profile: ProfileChoice;
  places: number;
  roundDays: number;
  computerGames: ComputerGames;
  listed: boolean;
  difficulty: Difficulty;
  teamId: string;
}

interface Controls {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
}

const INITIAL: Settings = {
  ruleset: DEFAULT_SEVENS_RULESET,
  gameType: DEFAULT_GAME_TYPE,
  profile: DEFAULT_PROFILE_CHOICE,
  places: 8,
  roundDays: 7,
  computerGames: "simulate",
  listed: true,
  difficulty: "standard",
  teamId: "",
};

function listing(listed: boolean) {
  return listed ? "Other coaches can find this competition." : "Share the link or invite coaches to join.";
}

function OnlineFormat({ details, settings, update }: Controls & { details: CompetitionDetails }) {
  const { type, fields, format, modeSwitch } = details;
  return (
    <div className="mn-setup-columns">
      <Panel className="mn-setup-fields">
        {fields}
        <PitchField value={settings.gameType} onChange={(gameType) => {
          update({ gameType, profile: { ...settings.profile, draftBudget: draftRulesFor(gameType).budget } });
        }} />
        <Field label="Places">
          <select className="hud-field" value={settings.places}
            onChange={(event) => { update({ places: Number(event.target.value) }); }}>
            {PLACES[type].map((places) => <option key={places} value={places}>{places} teams</option>)}
          </select>
        </Field>
        <Field label="Pace" className={type === "league" ? "col-span-full" : ""}>
          <select className="hud-field" value={settings.roundDays}
            onChange={(event) => { update({ roundDays: Number(event.target.value) }); }}>
            {PACES.map((pace) => <option key={pace.days} value={pace.days}>{pace.label}</option>)}
          </select>
        </Field>
        {modeSwitch}
      </Panel>
      <FormatSummary type={type} format={format} title="Online sign-ups"
        game={{ kind: "single", gameType: settings.gameType }} ruleset={settings.ruleset}>
        <p>Each round can start early once every game in the previous round is complete.</p>
        <p className="mn-setup-note">{listing(settings.listed)} Computer teams fill empty places when you start.</p>
      </FormatSummary>
    </div>
  );
}

function OrganizerTeam({ settings, update, teams, team }: Controls & { teams: Team[]; team: Team | null }) {
  const reasons = team ? checkTeamCompatibility(team, profileFrom(settings.profile), settings).reasons : [];
  return (
    <Section title="Your team" bodyClassName="mn-setup-organizer">
      <select aria-label="Your team" value={settings.teamId} className="hud-field"
        onChange={(event) => { update({ teamId: event.target.value }); }}>
        <option value="">Organize without a team</option>
        {teams.map((choice) => (
          <option key={choice.id} value={choice.id} disabled={Boolean(choice.activeCompetitionId)}>
            {choice.name} ({choice.rosterName})
          </option>
        ))}
      </select>
      {team && <TeamArt team={team} />}
      {reasons.length > 0 && <Notice tone="bad">{reasons.join(" ")}</Notice>}
      <label>
        <input type="checkbox" className="hud-check" checked={settings.listed}
          onChange={(event) => { update({ listed: event.target.checked }); }} />
        List this competition under Open for sign-up
      </label>
      {!settings.listed && <p className="text-hud-dim">{listing(false)}</p>}
    </Section>
  );
}

function ComputerPlaces({ settings, update }: Controls) {
  return (
    <Section title="Computer teams" bodyClassName="mn-setup-organizer">
      <p>Computer teams fill any places left when you start.</p>
      <label>
        <input type="checkbox" className="hud-check" checked={settings.computerGames === "simulate"}
          onChange={(event) => { update({ computerGames: event.target.checked ? "simulate" : "play" }); }} />
        Simulate games between computer teams when the round opens
      </label>
      {settings.computerGames === "play" && <p className="text-hud-dim">You can play or simulate each of those games.</p>}
      <div>
        <p className="hud-label mb-2">Computer difficulty</p>
        <DifficultyPicker compact value={settings.difficulty} onChange={(difficulty) => { update({ difficulty }); }} />
      </div>
    </Section>
  );
}

function OnlineReview({ details, settings, team }: {
  details: CompetitionDetails;
  settings: Settings;
  team: Team | null;
}) {
  const { type, format, name } = details;
  const pace = PACES.find(({ days }) => days === settings.roundDays);
  const difficulty = DIFFICULTIES.find(({ id }) => id === settings.difficulty);
  return (
    <div className="mn-setup-columns">
      <Panel className="mn-setup-summary">
        <h2>{name.trim() || "Choose a name on Format"}</h2>
        <p>{settings.places} places · {pace?.label}</p>
        <p>{team ? `Your team · ${team.name} · ${team.rosterName}` : "Organizing without a team"}</p>
        <p className="mn-setup-note">{settings.listed ? "Public sign-ups" : "Link or invitation only"}</p>
      </Panel>
      <FormatSummary type={type} format={format}
        game={{ kind: "single", gameType: settings.gameType }} ruleset={settings.ruleset}>
        <RosterProfileSummary value={settings.profile} />
        <p>Computer · {difficulty?.label}</p>
        <p>{settings.computerGames === "simulate"
          ? "Games between computer teams run automatically."
          : "You play or simulate games between computer teams."}</p>
      </FormatSummary>
    </div>
  );
}

export function OnlineCompetitionBuilder({ uid, ...details }: CompetitionDetails & { uid: string }) {
  const [library] = useTeamLibrary();
  const [settings, setSettings] = useState(INITIAL);
  const update = (patch: Partial<Settings>) => {
    setSettings((current) => ({ ...current, ...patch }));
  };
  const team = library.find((candidate) => candidate.id === settings.teamId) ?? null;
  const teams = library.filter((candidate) =>
    candidate === team || (!candidate.computerCoached && !candidate.activeCompetitionId)
  );
  const open = () => {
    const profile = profileFrom(settings.profile);
    const { places, listed, roundDays, computerGames } = settings;
    return openOnlineCompetition({
      type: details.type,
      name: details.name,
      format: details.format,
      ruleset: settings.ruleset,
      gameType: settings.gameType,
      computerDifficulty: settings.difficulty,
      organizerUid: uid,
      team,
      online: { places, listed, roundDays, computerGames },
      ...(profile && { profile }),
    });
  };

  return (
    <CompetitionSteps
      type={details.type}
      format={<OnlineFormat details={details} settings={settings} update={update} />}
      rules={
        <CompetitionRulesStep
          sevens={settings.gameType === DEFAULT_GAME_TYPE}
          ruleset={settings.ruleset}
          onRuleset={(ruleset) => { update({ ruleset }); }}
          profile={settings.profile}
          onProfile={(profile) => { update({ profile }); }}
        />
      }
      review={<OnlineReview details={details} settings={settings} team={team} />}
      confirm="Open sign-ups"
      create={open}
    >
      <OrganizerTeam settings={settings} update={update} teams={teams} team={team} />
      <ComputerPlaces settings={settings} update={update} />
    </CompetitionSteps>
  );
}
