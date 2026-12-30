import { type ReactNode, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { type CompetitionContext, competitionPath } from "../competition/types";
import type { MatchSaveRepository } from "../game/persistence/MatchSaveRepository";
import type { SeatedTeams } from "../game/seating";
import { HudButton, Notice } from "../ui/components/componentWarehouse/HudKit";
import { GameHUD, type OnlineMatchMenuProps } from "../ui/components/hud/GameHUD";
import { LoadingScreen } from "../ui/components/hud/LoadingScreen";
import { PitchWeather } from "../ui/components/hud/PitchWeather";
import { linkBoard } from "../ui/pad/boardLink";
import { appSound } from "../ui/sound/SoundManager";
import { SoundSuite } from "../ui/sound/SoundSuite";
import { HostEventBus } from "./HostEventBus";
import { matchStart } from "./matchStart";
import type { RustMatch, RustMatchStart } from "./RustMatch";
import { useRustMatch } from "./useRustMatch";

interface RustGamePageProps {
  connected?: RustMatch;
  onlineMenu?: OnlineMatchMenuProps | undefined;
  opening?: RustMatchStart;
  hostBus?: HostEventBus;
  opponents?: "computer" | "deathbowl" | undefined;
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
  const [eventBus] = useState(() => props.connected?.eventBus ?? props.hostBus ?? new HostEventBus());
  const [start] = useState(() => props.connected?.start ?? props.opening ?? matchStart(props, location.state));

  useEffect(() => linkBoard(eventBus), [eventBus]);
  useSound(eventBus);
  const failed = useRustMatch(start, eventBus, props);
  useEffect(() => {
    if (!start) void navigate(props.opponents === "deathbowl" ? "/deathbowl" : "/", { replace: true });
  }, [start, navigate, props.opponents]);

  if (!start) return null;
  if (failed) {
    return (
      <div className="hud-page flex h-full w-full flex-col items-center justify-center gap-4 px-6">
        <Notice tone="bad" role="alert" title="The match could not start" className="w-full max-w-md">
          The Rust engine could not open this match. Reload to try again.
        </Notice>
        <HudButton onClick={() => { globalThis.location.reload(); }}>Reload</HudButton>
        <HudButton variant="ghost" onClick={() => void navigate("/")}>Back to Menu</HudButton>
      </div>
    );
  }
  const fixture = start.save?.competition ?? start.competitionContext;
  return (
    <div className="w-full h-full relative">
      <LoadingScreen eventBus={eventBus} teams={start.teams} />
      <PitchWeather eventBus={eventBus} />
      <GameHUD
        mode={start.lab ? "sandbox" : "normal"}
        eventBus={eventBus}
        {...(props.onlineMenu && { onlineMenu: props.onlineMenu })}
        driveTask={props.driveTask}
        saveSlot={props.saveSlot}
        {...(props.panel === undefined ? {} : { sandboxPanel: props.panel })}
        {...(fixture ? { leaveTo: competitionPath(fixture), fixtureContext: fixture } : {})}
      />
    </div>
  );
}
