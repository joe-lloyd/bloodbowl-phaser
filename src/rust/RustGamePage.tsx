import { type ReactNode, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { type CompetitionContext, competitionPath } from "../competition/types";
import {
  type MatchSaveRepository,
  readMatchSave,
} from "../game/persistence/MatchSaveRepository";
import type { SeatedTeams } from "../game/seating";
import type { GameType } from "../game/variants/gameTypes";
import type { Venue } from "../game/variants/pitchLayouts";
import type { MatchSave } from "../headless/serialization";
import { getActiveOnlineMatch } from "../network/OnlineMatch";
import { DIFFICULTIES, type Difficulty } from "../simulation/ai/difficulty";
import type { Team } from "../types/Team";
import { GameHUD } from "../ui/components/hud/GameHUD";
import { LoadingScreen } from "../ui/components/hud/LoadingScreen";
import { PitchWeather } from "../ui/components/hud/PitchWeather";
import { linkBoard } from "../ui/pad/boardLink";
import { appSound } from "../ui/sound/SoundManager";
import { SoundSuite } from "../ui/sound/SoundSuite";
import { HostEventBus } from "./HostEventBus";
import type { RustMatch, RustMatchStart } from "./RustMatch";
import { useRustMatch } from "./useRustMatch";

interface RouteState {
  team1?: Team;
  team2?: Team;
  competitionContext?: CompetitionContext;
  progressionEnabled?: boolean;
  resumeSave?: MatchSave;
  gameType?: GameType;
  venue?: Venue;
  computerTeamId?: string;
  difficulty?: Difficulty;
}

interface RustGamePageProps {
  teams?: SeatedTeams | undefined;
  progressionEnabled?: boolean | undefined;
  competitionContext?: CompetitionContext | undefined;
  panel?: ReactNode;
  driveTask?: string | undefined;
  saveSlot?: MatchSaveRepository | undefined;
}

const isRoute = (state: unknown): state is RouteState =>
  typeof state === "object" && state !== null;

function savedLocalMatch(): MatchSave | undefined {
  const save = readMatchSave();
  return save && !save.computer ? save : undefined;
}

function seatedIn(props: RustGamePageProps, route: RouteState): SeatedTeams | undefined {
  if (props.teams) return props.teams;
  return route.team1 && route.team2 ? [route.team1, route.team2] : undefined;
}

function computerStart(route: RouteState): Partial<RustMatchStart> | null {
  if (getActiveOnlineMatch()?.kind !== "computer") return null;
  const save = readMatchSave();
  const saved = save?.computer && "computerTeamId" in save.computer ? save.computer : undefined;
  const teamId = saved?.computerTeamId ?? route.computerTeamId;
  if (teamId === undefined) return null;
  const teams = saved && save ? save.teams : seatedIn({}, route);
  const human = teams?.find(({ id }) => id !== teamId);
  if (!teams || !human) return null;
  const difficulty = DIFFICULTIES.find(({ id }) => id === (saved?.difficulty ?? route.difficulty));
  return {
    teams: structuredClone(teams),
    save: saved && save ? save : undefined,
    viewer: { company: "computer", teamId: human.id },
    computer: { teamId, difficulty: difficulty?.id ?? "standard" },
  };
}

function startOf(props: RustGamePageProps, route: RouteState): RustMatchStart | null {
  const computer = computerStart(route);
  if (computer) getActiveOnlineMatch()?.close();
  const save = props.teams ? undefined : (route.resumeSave ?? savedLocalMatch());
  const teams = computer?.teams ?? save?.teams ?? seatedIn(props, route);
  if (!teams) return null;
  return {
    teams,
    save,
    progressionEnabled: props.progressionEnabled ?? route.progressionEnabled,
    competitionContext: props.competitionContext ?? route.competitionContext,
    gameType: route.gameType,
    venue: route.venue,
    ...computer,
    teams,
  };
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
  const [start] = useState(() => {
    const route: unknown = location.state;
    return startOf(props, isRoute(route) ? route : {});
  });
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
