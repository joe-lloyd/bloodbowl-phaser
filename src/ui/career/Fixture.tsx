import { useEffect, useState } from "react";
import type { Result } from "../../boundary/career";
import { LocalStorageMatchSaveRepository } from "../../game/persistence/MatchSaveRepository";
import { HostEventBus } from "../../rust/HostEventBus";
import { RustGamePage } from "../../rust/RustGamePage";
import { scriptedMatch } from "../../rust/scriptedMatch";
import type { EventBus } from "../../services/EventBus";
import { scopeEventBus } from "../../services/scopedEventBus";
import { GamePhase } from "../../types/GameState";
import { GameEventNames } from "../../types/events";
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

export function Fixture(props: Props) {
  return <RustFixture {...props} />;
}
