import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GAME_TYPE_LABELS } from "../../../game/variants/gameTypes";
import { VenuePicker } from "../common/VenuePicker";
import type { Team } from "../../../types/Team";
import {
  HudButton,
  hudButtonClass,
  Notice,
  PageShell,
} from "../componentWarehouse/HudKit";
import {
  DifficultyChoice,
  OpponentChoice,
  TeamSlot,
} from "../setup/SetupParts";
import { TeamPicker } from "../setup/TeamPicker";
import { type MatchSetup, useMatchSetup } from "../setup/useMatchSetup";
import { OfflinePlayPanel } from "./OfflinePlayPanel";

type Slot = 1 | 2;

function slotRole(setup: MatchSetup, slot: Slot): string {
  if (slot === 1) return "Home";
  return setup.opponent === "computer" ? "Computer" : "Away";
}

function Picker({
  setup,
  slot,
  onClose,
}: {
  setup: MatchSetup;
  slot: Slot;
  onClose: () => void;
}) {
  const pick = (team: Team) => {
    if (slot === 1) setup.setHome(team);
    else setup.setAway(team);
    onClose();
  };
  return (
    <TeamPicker
      title={`${slotRole(setup, slot)} team`}
      slot={slot}
      teams={slot === 1 ? setup.teams : setup.awayChoices}
      selected={slot === 1 ? setup.home : setup.away}
      issues={setup.issues}
      chip={setup.chip}
      onPick={pick}
      onClose={onClose}
      {...(slot === 2 && {
        random: (candidates: Team[]) => {
          const others = candidates.filter((team) => team.id !== setup.home?.id);
          const choice = others[Math.floor(Math.random() * others.length)];
          if (choice) pick(choice);
        },
      })}
    />
  );
}

function Matchup({
  setup,
  onOpen,
}: {
  setup: MatchSetup;
  onOpen: (slot: Slot) => void;
}) {
  return (
    <div className="mn-matchup">
      <TeamSlot
        role={slotRole(setup, 1)}
        team={setup.home}
        waiting={setup.hosting ? "Pick in the lobby" : null}
        onOpen={() => {
          onOpen(1);
        }}
      />
      <div className="mn-vs" aria-hidden="true">
        VS
      </div>
      <TeamSlot
        role={slotRole(setup, 2)}
        team={setup.away}
        flip
        waiting={setup.hosting ? "Joins with your code" : null}
        onOpen={() => {
          onOpen(2);
        }}
      />
    </div>
  );
}

function Counted({ setup }: { setup: MatchSetup }) {
  return (
    <div className="mn-count">
      <label>
        <input
          type="checkbox"
          className="hud-check"
          checked={setup.progressionEnabled}
          onChange={(event) => {
            setup.setProgressionEnabled(event.target.checked);
          }}
        />
        Count this game
      </label>
      <span>Keep SPP and advances. Injuries, gold and the match record reset.</span>
    </div>
  );
}

function TeamShortage({ setup }: { setup: MatchSetup }) {
  const local = setup.opponent === "human";
  if (setup.teams.length >= (local ? 2 : 1)) return null;
  return (
    <div className="mn-short">
      <span>{local ? "You need two teams to play on this screen." : "Choose a home team to play the computer."}</span>
      <Link to="/build-team/new-team" className={hudButtonClass("primary")}>
        Build a team
      </Link>
      {local && (
        <HudButton onClick={() => {
          setup.setOpponent("computer");
        }}>
          Play the computer
        </HudButton>
      )}
    </div>
  );
}

function Blocking({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Notice tone="blood" role="alert" className="mt-4">
      {count} player{count === 1 ? "" : "s"} must advance in Manage Team before
      this match can start.
    </Notice>
  );
}

function OfflineArt({ setup }: { setup: MatchSetup }) {
  if (setup.opponent !== "computer") return null;
  const rosters = [...setup.teams, ...setup.computerTeams].map(
    (team) => team.rosterName
  );
  return <OfflinePlayPanel rosters={[...new Set(rosters)]} />;
}

export function TeamSelect() {
  const navigate = useNavigate();
  const setup = useMatchSetup();
  const [picking, setPicking] = useState<Slot | null>(null);
  return (
    <PageShell
      className="mn-setup"
      actionBar={
        <>
          <HudButton variant="ghost" onClick={() => void navigate("/")}>
            ← Pitches
          </HudButton>
          <HudButton
            variant="primary"
            size="lg"
            onClick={setup.start}
            disabled={!setup.canStart}
          >
            {setup.hosting ? "Host game →" : "Start Game →"}
          </HudButton>
        </>
      }
    >
      <header className="mn-setup-head">
        <h1>{GAME_TYPE_LABELS[setup.gameType]}</h1>
        <OpponentChoice value={setup.opponent} onChange={setup.setOpponent} />
      </header>
      <VenuePicker
        gameType={setup.gameType}
        venue={setup.venue}
        onChange={setup.setVenue}
        disabled={false}
      />
      <Matchup setup={setup} onOpen={setPicking} />
      {setup.opponent === "computer" && (
        <DifficultyChoice value={setup.difficulty} onChange={setup.setDifficulty} />
      )}
      {!setup.hosting && (
        <>
          <TeamShortage setup={setup} />
          <Blocking count={setup.blocking.length} />
          <Counted setup={setup} />
        </>
      )}
      <OfflineArt setup={setup} />
      {picking !== null && (
        <Picker
          setup={setup}
          slot={picking}
          onClose={() => {
            setPicking(null);
          }}
        />
      )}
    </PageShell>
  );
}
