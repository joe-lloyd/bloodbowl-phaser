import { useEffect, useState } from "react";
import type { Result } from "../../boundary/career";
import { LocalStorageMatchSaveRepository } from "../../game/persistence/MatchSaveRepository";
import { createComputerMatch } from "../../network/ComputerMatch";
import { setActiveOnlineMatch } from "../../network/OnlineMatch";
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

export function Fixture({ drive, complete, task }: Props) {
  const [eventBus] = useState(() => new EventBus());
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const { teams, opening } = drive;
    const match = createComputerMatch({
      eventBus, teams, opening, humanTeamId: teams[0].id, coach: coachFor("standard"),
    });
    setActiveOnlineMatch(match);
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
    queueMicrotask(() => { setReady(true); });
    return () => {
      events.dispose();
      match.close();
      setActiveOnlineMatch(null);
    };
  }, [eventBus, drive, complete, task]);
  if (!ready) return null;
  return <>
    <PitchCall bus={eventBus} drive={drive} />
    <GamePage eventBus={eventBus} teams={drive.teams} driveTask={task} resumed saveSlot={isolated} />
  </>;
}
