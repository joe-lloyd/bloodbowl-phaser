import { Activity, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { createCompetition } from "../../../competition/create";
import { getComputerTeamTemplates } from "../../../competition/computerTeamTemplates";
import { pickComputerTemplates } from "../../../competition/computerFill";
import { CompetitionRulesStep, RosterProfileSummary } from "../competition/RosterProfileSection";
import {
  DEFAULT_PROFILE_CHOICE,
  profileFrom,
} from "../competition/profileChoice";
import { OnlineCompetitionBuilder } from "../competition/OnlineCompetitionBuilder";
import { BuilderModeSwitch, type BuilderMode } from "../competition/BuilderModeSwitch";
import { DifficultyPicker } from "../competition/DifficultyPicker";
import { type ComputerTeamTemplate } from "../../../data/computerTeamCatalogue";
import {
  type CompetitionType,
  type TournamentFormat,
} from "../../../competition/types";
import {
  checkTeamCompatibility,
} from "../../../competition/rosterRules";
import { useTeamLibrary, useTeamLibraryStatus } from "../../hooks/useTeamLibrary";
import { TeamLibraryFallback } from "../TeamManagement/TeamLibraryGate";
import { DIFFICULTIES, type Difficulty } from "../../../simulation/ai/difficulty";
import { type SeasonFormat, type Team } from "../../../types/Team";
import { useSignedInThen } from "../menu/signIn";
import { useAuth } from "../../hooks/useAuth";
import {
  DEFAULT_SEVENS_RULESET,
  NAF_SEVENS_RULESET,
  type SevensRuleset,
} from "../../../game/rules/sevensRuleset";
import { ComputerPick } from "../competition/ComputerPick";
import { CompetitionSteps } from "../competition/CompetitionSteps";
import {
  type CompetitionDetails,
  FormatSummary,
  LocalPitches,
  LocalSchedule,
  NameField,
  TournamentFormatField,
} from "../competition/CompetitionFormat";
import {
  DEFAULT_GAME_TYPE,
  type GameType,
  isGameType,
} from "../../../game/variants/gameTypes";
import {
  fitRounds,
  formatGameTypes,
} from "../../../game/rules/seasonFormat";
import { seasonRoundRules } from "../../../competition/homeLeague";
import { draftRulesFor } from "../../../game/rules/draftRules";
import {
  cx,
  Field,
  HudButton,
  hudChoiceClass,
  Panel,
  Section,
} from "../componentWarehouse/HudKit";

interface Candidate {
  id: string;
  team: Team;
  ownerUid?: string | undefined;
}

function roundCount(
  type: CompetitionType,
  format: TournamentFormat,
  entrants: number
): number {
  const teams = Math.max(2, entrants);
  if (type === "tournament" && format === "single-elimination")
    return Math.ceil(Math.log2(teams));
  return teams % 2 === 0 ? teams - 1 : teams;
}

function teamBuildType(involved: readonly GameType[]): GameType {
  return involved.find((gameType) => gameType !== "gutter-bowl") ?? "gutter-bowl";
}

interface ComputerRow {
  id: number;
  template: ComputerTeamTemplate;
}

function SeedSummary({ name, teams, computerRows, rounds }: {
  name: string;
  teams: Candidate[];
  computerRows: ComputerRow[];
  rounds: number;
}) {
  const count = teams.length + computerRows.length;
  return (
    <Panel className="mn-setup-summary">
      <h2>{name.trim() || "Choose a name on Format"}</h2>
      {count < 2 ? (
        <p>Select at least two teams on Entrants.</p>
      ) : (
        <p>{count} teams · {rounds} {rounds === 1 ? "round" : "rounds"}</p>
      )}
      <ol className="mn-setup-seeds">
        {teams.map(({ team }) => <li key={team.id}>{team.name} · {team.rosterName}</li>)}
        {computerRows.map(({ id, template }) => (
          <li key={id}>{template.name} · {template.rosterName} · {template.buildName}</li>
        ))}
      </ol>
    </Panel>
  );
}

function LocalCompetitionBuilder({ type, name, format, fields, modeSwitch }: CompetitionDetails) {
  const [searchParams] = useSearchParams();
  const nextComputerId = useRef(1);
  const { user } = useAuth();
  const [selected, setSelected] = useState<string[]>([]);
  const [ruleset, setRuleset] = useState<SevensRuleset>(() =>
    searchParams.get("ruleset") === NAF_SEVENS_RULESET
      ? NAF_SEVENS_RULESET
      : DEFAULT_SEVENS_RULESET
  );
  const [chosenFormat, setGameFormat] = useState<SeasonFormat>(() => {
    const pitch = searchParams.get("gameType");
    return { kind: "single", gameType: isGameType(pitch) ? pitch : DEFAULT_GAME_TYPE };
  });
  const [involved, setInvolved] = useState<readonly GameType[]>(() => formatGameTypes(chosenFormat));
  const gameType = teamBuildType(involved);
  const [profileChoice, setProfileChoice] = useState(() => ({
    ...DEFAULT_PROFILE_CHOICE,
    draftBudget: draftRulesFor(gameType).budget,
  }));
  const templates = useMemo(() => getComputerTeamTemplates({ ruleset, gameType }), [ruleset, gameType]);
  const rosters = [...new Set(templates.map((template) => template.rosterName))];
  const [computerRows, setComputerRows] = useState<ComputerRow[]>(() => {
    const template = templates.find(
      (candidate) => candidate.id === searchParams.get("computer")
    );
    return template ? [{ id: 0, template }] : [];
  });
  const [leagueSize, setLeagueSize] = useState(16);
  const [difficulty, setDifficulty] = useState<Difficulty>("standard");
  const [localTeams] = useTeamLibrary();

  const profile = profileFrom(profileChoice);

  const candidates: Candidate[] = localTeams
    .filter((team) => !team.computerCoached)
    .map((team) => ({ id: team.id, team, ownerUid: user?.uid }));

  const chosen = selected.flatMap((id) => candidates.find((candidate) => candidate.id === id) ?? []);

  const toggle = (id: string) => {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((candidate) => candidate !== id)
        : [...current, id]
    );
  };

  const addComputerTeams = (count: number) => {
    const ids = Array.from({ length: count }, () => nextComputerId.current++);
    setComputerRows((rows) => {
      const picks = pickComputerTemplates({
        templates,
        count,
        rosters: chosen.map((candidate) => candidate.team.rosterName),
        picked: rows.map((row) => row.template),
        random: Math.random,
      });
      return [
        ...rows,
        ...picks.map((template, index) => ({ id: ids[index] ?? -index, template })),
      ];
    });
  };

  const entrantCount = chosen.length + computerRows.length;
  const rounds = roundCount(type, format, entrantCount);
  const pitchRounds = entrantCount < 2 ? Math.max(rounds, involved.length) : rounds;
  const gameFormat = fitRounds(chosenFormat, pitchRounds);

  const create = () => createCompetition({
    ruleset,
    ...seasonRoundRules(gameFormat, { first: 0, count: rounds }, Math.random),
    gameType,
    type,
    name,
    format,
    organizerUid: user?.uid ?? null,
    entrants: [
      ...chosen.map((candidate) => ({ team: candidate.team, ownerUid: candidate.ownerUid ?? null })),
      ...computerRows.map((row) => ({ computerTemplateId: row.template.id })),
    ],
    ...(profile && { profile }),
    computerDifficulty: difficulty,
  });

  const setup = (
    <div className="mn-setup-columns">
      <Panel className="mn-setup-fields">
        {fields}
        {type === "league" && (
          <Field label="League size">
            <select aria-label="League size" className="hud-field" value={leagueSize}
              onChange={(event) => { setLeagueSize(Number(event.target.value)); }}>
              {[8, 16, 32].map((size) => <option key={size} value={size}>{size} teams</option>)}
            </select>
          </Field>
        )}
        <LocalPitches
          scope={type}
          rounds={pitchRounds}
          value={chosenFormat}
          onChange={(next, nextInvolved) => {
            const nextBuild = teamBuildType(nextInvolved);
            setGameFormat(next);
            setInvolved(nextInvolved);
            if (nextBuild !== gameType) {
              setProfileChoice((choice) => ({ ...choice, draftBudget: draftRulesFor(nextBuild).budget }));
            }
          }}
        />
        {modeSwitch}
      </Panel>
      <FormatSummary type={type} format={format} game={gameFormat} ruleset={ruleset}>
        <LocalSchedule type={type} format={format} leagueSize={leagueSize} />
        <p className="mn-setup-note">Your teams keep their development. Each computer team starts as a copy of its template.</p>
      </FormatSummary>
    </div>
  );

  const rules = (
    <CompetitionRulesStep
      sevens={involved.includes(DEFAULT_GAME_TYPE)}
      ruleset={ruleset}
      onRuleset={setRuleset}
      profile={profileChoice}
      onProfile={setProfileChoice}
    />
  );

  const review = (
    <div className="mn-setup-columns">
      <SeedSummary name={name} teams={chosen} computerRows={computerRows} rounds={rounds} />
      <FormatSummary type={type} format={format} game={gameFormat} ruleset={ruleset}>
        <RosterProfileSummary value={profileChoice} />
        {computerRows.length > 0 && <p>Computer · {DIFFICULTIES.find(({ id }) => id === difficulty)?.label}</p>}
        <p className="mn-setup-note">Teams can enter only one active competition at a time.</p>
      </FormatSummary>
    </div>
  );

  return (
    <CompetitionSteps
      type={type}
      format={setup}
      rules={rules}
      review={review}
      confirm="Generate competition"
      create={create}
    >
      <Section title="Your teams" aside={`${String(chosen.length)} selected`}>
        <p className="mb-4 font-hud-body text-hud-sm text-hud-dim">
          {candidates.length > 0 ? "Pick teams in seed order. Computer teams follow your picks." : "You can start with computer teams or build a team in Teams."}
        </p>
        <div className="grid min-w-0 gap-2">
          {candidates.map((candidate) => {
            const seed = selected.indexOf(candidate.id) + 1;

            const committed = !!candidate.team.activeCompetitionId;
            const reasons = [
              ...new Set(
                involved.flatMap(
                  (each) =>
                    checkTeamCompatibility(candidate.team, profile, {
                      ruleset,
                      gameType: each,
                    }).reasons
                )
              ),
            ];
            return (
              <button
                key={candidate.id}
                disabled={committed}
                onClick={() => {
                  toggle(candidate.id);
                }}
                aria-pressed={seed > 0}
                title={
                  committed
                    ? "Already entered in an active competition"
                    : undefined
                }
                className={cx(
                  hudChoiceClass(seed > 0),
                  "flex flex-col justify-start p-3 font-hud-body text-hud-sm text-hud-bone",
                  !committed && reasons.length > 0 &&
                    "ring-1 ring-inset ring-hud-bad/60"
                )}
              >
                <span>
                  {seed > 0 && (
                    <span className="font-hud-label font-bold uppercase tracking-[0.06em] text-hud-gold">
                      Seed {seed}:{" "}
                    </span>
                  )}
                  {candidate.team.name} · {candidate.team.rosterName}
                  {committed ? " · Already entered" : ""}
                </span>
                {!committed && reasons.length > 0 && (
                  <span className="mt-1 text-hud-sm leading-snug text-hud-bad-soft">
                    {reasons.join(" ")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Computer teams">
        <p className="mb-4 font-hud-body text-hud-sm text-hud-dim">
          Play against the computer, take over a team or simulate computer matches.
        </p>
        {type === "league" && (
          <div className="mb-5 space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <HudButton
                variant="primary"
                disabled={entrantCount >= leagueSize}
                onClick={() => {
                  addComputerTeams(leagueSize - entrantCount);
                }}
              >
                Fill league with computer teams
              </HudButton>
            </div>
            <p className="font-hud-body text-hud-sm text-hud-dim" role="status">
              {entrantCount} selected · Fill to {leagueSize} teams
            </p>
          </div>
        )}
        {computerRows.length > 0 && (
          <ul className="mb-4 space-y-2">
            {computerRows.map((row, index) => (
              <ComputerPick
                key={row.id}
                seed={chosen.length + index + 1}
                team={row.template}
                templates={templates}
                rosters={rosters}
                onChange={(template) => {
                  setComputerRows((rows) => rows.map((each) => each.id === row.id ? { ...each, template } : each));
                }}
                onRemove={() => { setComputerRows((rows) => rows.filter((each) => each.id !== row.id)); }}
              />
            ))}
          </ul>
        )}
        <HudButton
          onClick={() => {
            addComputerTeams(1);
          }}
        >
          + Add computer team
        </HudButton>
        {computerRows.length > 0 && (
          <div className="mt-4">
            <p className="hud-label mb-2">Computer difficulty</p>
            <DifficultyPicker compact value={difficulty} onChange={setDifficulty} />
          </div>
        )}
      </Section>
    </CompetitionSteps>
  );
}

function useBuilderMode() {
  const status = useTeamLibraryStatus();
  const { user, onlineAvailable, ready } = useAuth();
  const signedInThen = useSignedInThen();
  const [mode, setMode] = useState<BuilderMode>("local");
  const selected = useRef<HTMLButtonElement>(null);
  const switching = useRef(false);
  const active = user && mode === "online" ? "online" : "local";
  useLayoutEffect(() => {
    if (status !== "loaded") return;
    if (switching.current) selected.current?.focus();
    switching.current = false;
  }, [active, status]);
  const change = (next: BuilderMode) => {
    if (next === active) return;
    void signedInThen(() => {
      switching.current = true;
      setMode(next);
    });
  };
  const modeSwitch = ready && onlineAvailable && (
    <BuilderModeSwitch mode={active} onChange={change} selected={selected} />
  );
  return { user, active, modeSwitch, status };
}

export function CompetitionBuilder({ type }: { type: CompetitionType }) {
  const { user, active, modeSwitch, status } = useBuilderMode();
  const [name, setName] = useState("");
  const [format, setFormat] = useState<TournamentFormat>("single-elimination");
  const fields = (
    <>
      <NameField name={name} onChange={setName} />
      {type === "tournament" && <TournamentFormatField value={format} onChange={setFormat} />}
    </>
  );
  const details = { type, name, format, fields, modeSwitch };

  return (
    <>
      {status !== "loaded" && <TeamLibraryFallback status={status} />}
      <Activity mode={status === "loaded" && active === "local" ? "visible" : "hidden"}>
        <LocalCompetitionBuilder {...details} />
      </Activity>
      {user && (
        <Activity mode={status === "loaded" && active === "online" ? "visible" : "hidden"}>
          <OnlineCompetitionBuilder key={user.uid} {...details} uid={user.uid} />
        </Activity>
      )}
    </>
  );
}
