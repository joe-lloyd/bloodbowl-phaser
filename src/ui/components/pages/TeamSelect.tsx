import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Team } from "../../../types/Team";
import {
  HudButton,
  Notice,
  PageShell,
  Panel,
} from "../componentWarehouse/HudKit";
import {
  DifficultyChoice,
  OpponentChoice,
  PitchBanner,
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
  const computer = setup.opponent === "computer";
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
      <div
        className={computer ? "mn-matchup-foot" : "mn-matchup-foot mn-reserved"}
        inert={!computer}
      >
        <DifficultyChoice value={setup.difficulty} onChange={setup.setDifficulty} />
      </div>
    </div>
  );
}

function Counted({ setup }: { setup: MatchSetup }) {
  return (
    <Panel className="mt-4 p-4">
      <label className="flex cursor-pointer items-center gap-3 text-hud-base text-hud-bone">
        <input
          type="checkbox"
          className="hud-check"
          checked={setup.progressionEnabled}
          onChange={(event) => {
            setup.setProgressionEnabled(event.target.checked);
          }}
        />
        Count this game: players keep the SPP and advancements they earn.
        Injuries, gold and the win-loss record do not carry.
      </label>
    </Panel>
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
      actionBar={
        <>
          <HudButton variant="ghost" onClick={() => void navigate("/")}>
            ← Back to Menu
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
      <PitchBanner
        gameType={setup.gameType}
        venue={setup.venue}
        onVenue={setup.setVenue}
      />
      <div className="mt-5">
        <OpponentChoice value={setup.opponent} onChange={setup.setOpponent} />
      </div>
      <Matchup setup={setup} onOpen={setPicking} />
      {!setup.hosting && (
        <>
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
