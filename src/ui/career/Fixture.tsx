import { useEffect, useState } from "react";
import type { Result } from "../../boundary/career";
import { LocalStorageMatchSaveRepository } from "../../game/persistence/MatchSaveRepository";
import { createComputerMatch } from "../../network/ComputerMatch";
import { setActiveOnlineMatch } from "../../network/OnlineMatch";
import { usesRustEngine } from "../../rust/engineSwitch";
import { HostEventBus } from "../../rust/HostEventBus";
import { RustGamePage } from "../../rust/RustGamePage";
import { scriptedMatch } from "../../rust/scriptedMatch";
import { EventBus } from "../../services/EventBus";
import { scopeEventBus } from "../../services/scopedEventBus";
import { coachFor } from "../../simulation/ai/difficulty";
import { GamePhase } from "../../types/GameState";
import { GameEventNames } from "../../types/events";
import { GamePage } from "../pages/GamePage";
import { type Drive, finish } from "./drives";
import { PitchCall } from "./PitchCall";

const isolated = new LocalStorageMatchSaveRepository(null);

interface Props {
  drive: Drive;
  task: string;
  complete: (result: Result) => void;
}

function useResult({ drive, complete, task }: Props, eventBus: EventBus) {
  useEffect(() => {
    const { teams, opening } = drive;
    const events = scopeEventBus(eventBus);
    let passed = false;
    function done(goal?: { teamId: string; scorerId?: string }) {
      events.dispose();
      const result = finish(drive, opening.state, goal);
      if (drive.stop === "Brass") result.objective = { task, met: passed };
      complete(result);
    }
    events.on(GameEventNames.PassCompleted, ({ playerId, catcherId }) => {
      if (teams[0].players.find(p => p.number === 2)?.id === playerId && teams[0].players.some(p => p.id === catcherId)) passed = true;
    });
    events.on(GameEventNames.Touchdown, goal => {
      done(goal);
    });
    events.on(GameEventNames.PhaseChanged, ({ phase }) => {
      if (phase !== GamePhase.HALFTIME && phase !== GamePhase.GAME_OVER) return;
      done();
    });
    return () => { events.dispose(); };
  }, [eventBus, drive, complete, task]);
}

function RustFixture(props: Props) {
  const { drive, task } = props;
  const [eventBus] = useState(() => new HostEventBus());
  const [opening] = useState(() => scriptedMatch(drive.teams, drive.opening));
  useResult(props, eventBus);
  return <>
    <PitchCall bus={eventBus} drive={drive} />
    <RustGamePage hostBus={eventBus} opening={opening} driveTask={task} saveSlot={isolated} />
  </>;
}

function PhaserFixture(props: Props) {
  const { drive, task } = props;
  const [eventBus] = useState(() => new EventBus());
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const { teams, opening } = drive;
    const match = createComputerMatch({
      eventBus, teams, opening, humanTeamId: teams[0].id, coach: coachFor("standard"),
    });
    setActiveOnlineMatch(match);
    queueMicrotask(() => { setReady(true); });
    return () => {
      match.close();
      setActiveOnlineMatch(null);
    };
  }, [eventBus, drive]);
  useResult(props, eventBus);
  if (!ready) return null;
  return <>
    <PitchCall bus={eventBus} drive={drive} />
    <GamePage eventBus={eventBus} teams={drive.teams} driveTask={task} resumed saveSlot={isolated} />
  </>;
}

export function Fixture(props: Props) {
  return usesRustEngine() ? <RustFixture {...props} /> : <PhaserFixture {...props} />;
}
