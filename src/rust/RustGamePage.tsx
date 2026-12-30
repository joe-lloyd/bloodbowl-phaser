import { type ReactNode, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { type CompetitionContext, competitionPath } from "../competition/types";
import type { MatchSaveRepository } from "../game/persistence/MatchSaveRepository";
import type { SeatedTeams } from "../game/seating";
import { GameHUD } from "../ui/components/hud/GameHUD";
import { LoadingScreen } from "../ui/components/hud/LoadingScreen";
import { PitchWeather } from "../ui/components/hud/PitchWeather";
import { linkBoard } from "../ui/pad/boardLink";
import { appSound } from "../ui/sound/SoundManager";
import { SoundSuite } from "../ui/sound/SoundSuite";
import { HostEventBus } from "./HostEventBus";
import { matchStart } from "./matchStart";
import type { RustMatch } from "./RustMatch";
import { useRustMatch } from "./useRustMatch";

interface RustGamePageProps {
  teams?: SeatedTeams | undefined;
  progressionEnabled?: boolean | undefined;
  competitionContext?: CompetitionContext | undefined;
  panel?: ReactNode;
  driveTask?: string | undefined;
  saveSlot?: MatchSaveRepository | undefined;
}

function useSound(eventBus: HostEventBus): void {
  useEffect(() => {
    const suite = new SoundSuite(eventBus, appSound);
    suite.mount();
    return () => {
      suite.dispose();
      appSound.stop();
      appSound.setScene("menu");
    };
  }, [eventBus]);
}

export function RustGamePage(props: RustGamePageProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [eventBus] = useState(() => new HostEventBus());
  const [start] = useState(() => matchStart(props, location.state));
  const match = useRef<RustMatch | null>(null);

  useEffect(() => linkBoard(eventBus), [eventBus]);
  useSound(eventBus);
  useRustMatch(start, eventBus, match);
  useEffect(() => {
    if (!start) void navigate("/");
  }, [start, navigate]);

  if (!start) return null;
  const fixture = start.save?.competition ?? start.competitionContext;
  return (
    <div className="w-full h-full relative">
      <LoadingScreen eventBus={eventBus} teams={start.teams} />
      <PitchWeather eventBus={eventBus} />
      <GameHUD
        eventBus={eventBus}
        driveTask={props.driveTask}
        saveSlot={props.saveSlot}
        {...(props.panel === undefined ? {} : { sandboxPanel: props.panel })}
        {...(fixture ? { leaveTo: competitionPath(fixture), fixtureContext: fixture } : {})}
      />
    </div>
  );
}
