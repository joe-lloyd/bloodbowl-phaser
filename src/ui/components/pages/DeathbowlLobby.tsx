import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { type Team } from "../../../types/Team";
import { getRosterByRosterName } from "../../../data/RosterTemplates";
import { type EntryProblem } from "../../../game/deathbowl/entry";
import { deathbowlSaveSlot } from "../../../game/persistence/MatchSaveRepository";
import { type Difficulty } from "../../../simulation/ai/difficulty";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import { useWarmMatchArt } from "../../hooks/useWarmMatchArt";
import { matchTypeRules } from "../../../game/variants/gameTypeRules";
import { Chip, HudButton, Notice, PageShell, Panel } from "../componentWarehouse/HudKit";
import { LibraryDialog } from "../menu/LibraryDialog";
import { LibraryHeader, NewTeamLink } from "../menu/TeamCard";
import { VenueArt } from "../menu/VenueArt";
import { askToReplace } from "../setup/askToReplace";
import { PickCard } from "../setup/TeamPicker";
import { DifficultyChoice } from "../setup/SetupParts";
import {
  checkEntry,
  computerSeats,
  type DeathbowlEntryCheck,
  deathbowlTeams,
  enteredTeam,
} from "./deathbowlSeats";
import "./deathbowl.css";

const COMPUTER_SEATS = ["East", "South", "West"] as const;

function ArenaRules() {
  const [open, setOpen] = useState(false);
  const close = () => { setOpen(false); };
  const { turnsPerHalf, draft } = matchTypeRules("deathbowl");
  return (
    <>
      <HudButton aria-haspopup="dialog" onClick={() => { setOpen(true); }}>Rules</HudButton>
      {open && (
        <LibraryDialog label="Deathbowl rules" onDismiss={close}>
          <header>
            <h2>Deathbowl rules</h2>
            <HudButton onClick={close}>Close</HudButton>
          </header>
          <div className="mt-4 grid gap-3">
            <p>You play North. Three computer teams share the pitch with you. Each team gets {turnsPerHalf} turns per half.</p>
            <p>Two balls are in play. The highest points total wins. You can earn points for passes, knock-outs and interceptions as well as touchdowns.</p>
            <p>Bring {draft.minPlayers} to {draft.maxPlayers} players. New teams have a budget of {draft.budget.toLocaleString("en-GB")} gold. Star players and inducements stay home.</p>
          </div>
        </LibraryDialog>
      )}
    </>
  );
}

function ProblemList({ problems }: { problems: readonly EntryProblem[] }) {
  return (
    <ul className="mt-2 flex flex-col gap-1.5">
      {problems.map(({ rule, message }) => (
        <li key={`${rule}:${message}`} className="flex items-start gap-2">
          <Chip tone="blood">{rule}</Chip>
          <span>{message}</span>
        </li>
      ))}
    </ul>
  );
}

function EntryReport({ check }: { check: DeathbowlEntryCheck }) {
  return (
    <div data-testid="deathbowl-entry" className="mt-4 flex flex-col gap-3">
      {check.blocks.length > 0 ? (
        <Notice tone="bad" role="alert" title="This team cannot enter">
          <ProblemList problems={check.blocks} />
        </Notice>
      ) : (
        <Notice tone="good" role="status" title="Ready to enter" />
      )}
      {check.notices.length > 0 && (
        <Notice tone="warn" title="These stay home">
          <ProblemList problems={check.notices} />
        </Notice>
      )}
    </div>
  );
}

function Arena({ teams }: { teams: readonly Team[] | null }) {
  return (
    <section className="mn-death-arena">
      <VenueArt venue="deathbowl" />
      {teams ? (
        <dl className="mn-death-seats">
          {teams.map((team, index) => (
            <div key={team.id}>
              <dt>{COMPUTER_SEATS[index]}</dt>
              <dd>{team.name} <span>· {team.rosterName}</span></dd>
            </div>
          ))}
        </dl>
      ) : (
        <>
          <h2>Four teams · Two balls</h2>
          <p>East, South and West play against you.</p>
        </>
      )}
    </section>
  );
}

function YourTeam({ teams, picked, onPick }: {
  teams: readonly Team[];
  picked: Team | null;
  onPick: (team: Team) => void;
}) {
  const choices = useMemo(() => teams.filter((team) => !team.computerCoached)
    .map((team) => ({ team, squad: enteredTeam(team) })), [teams]);
  if (choices.length === 0) return <NewTeamLink />;
  return (
    <div className="hud-scroll mn-death-picks">
      {choices.map(({ team, squad }) => (
        <PickCard key={team.id} team={squad} picked={picked?.id === team.id}
          onPick={() => { onPick(team); }} />
      ))}
    </div>
  );
}

export function DeathbowlLobby() {
  const [library] = useTeamLibrary();
  const navigate = useNavigate();
  const [picked, setPicked] = useState<Team | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>("hard");
  const computers = useMemo(() => (picked ? computerSeats(picked) : null), [picked]);
  useWarmMatchArt([picked, ...(computers ?? [])]);
  const check = picked ? checkEntry(picked, getRosterByRosterName(picked.rosterName)) : null;
  const canStart = picked !== null && computers !== null && check?.blocks.length === 0;

  const start = async () => {
    if (!picked || !computers || !canStart) return;
    const replaces = deathbowlSaveSlot.read() !== null;
    if (replaces && !(await askToReplace("Starting a new Deathbowl match deletes your saved one.")))
      return;
    deathbowlSaveSlot.clear();
    const teams = deathbowlTeams(picked, computers);
    void navigate("/deathbowl/play", {
      state: { teams, humanTeamId: teams[0].id, difficulty },
    });
  };

  return (
    <PageShell
      className="mn-library mn-death"
      actionBar={
        <HudButton variant="primary" className="ml-auto" onClick={() => void start()} disabled={!canStart}>
          Start Match →
        </HudButton>
      }
    >
      <LibraryHeader title="Deathbowl" back={{ label: "Back to pitches", to: "/" }}>
        <ArenaRules />
      </LibraryHeader>
      <div className="mn-death-columns">
        <Panel as="section">
          <h2>Pick your team · North</h2>
          <YourTeam teams={library} picked={picked} onPick={setPicked} />
          {check && <EntryReport check={check} />}
        </Panel>
        <div className="mn-death-right">
          <Arena teams={computers} />
          <Panel as="section">
            <h2>Computer difficulty</h2>
            <DifficultyChoice value={difficulty} onChange={setDifficulty} />
          </Panel>
        </div>
      </div>
    </PageShell>
  );
}
