import { type ReactNode, useEffect, useRef, useState } from "react";
import Phaser from "phaser";
import { useLocation, useNavigate } from "react-router-dom";
import { useLabReplay } from "./useLabReplay";
import { EventBus } from "../../services/EventBus";
import { BootScene } from "../../scenes/BootScene";
import { GameScene } from "../../scenes/GameScene";
import { SandboxScene } from "../../scenes/SandboxScene";
import { KickoffPlaygroundScene } from "../../scenes/KickoffPlaygroundScene";
import { GameHUD, type OnlineMatchMenuProps } from "../components/hud/GameHUD";
import { PitchWeather } from "../components/hud/PitchWeather";
import { LoadingScreen } from "../components/hud/LoadingScreen";
import { ServiceContainer } from "../../services/ServiceContainer";
import { type Team } from "../../types/Team";
import {
  type CompetitionContext,
  competitionPath,
} from "../../competition/types";
import { GamePhase } from "../../types/GameState";
import { keepCanvasFitted } from "../../game/presentation/fitCanvas";
import { deviceRenderScale } from "../../game/presentation/screenPixels";
import { renderOnlyOnChange } from "../../game/presentation/renderOnChange";
import { type MatchSave } from "../../headless/serialization";
import {
  clearMatchSave,
  type MatchSaveRepository,
  readMatchSave,
} from "../../game/persistence/MatchSaveRepository";
import { appSound } from "../sound/SoundManager";
import { SoundSuite } from "../sound/SoundSuite";
import { linkBoard } from "../pad/boardLink";
import type { GameType } from "../../game/variants/gameTypes";
import type { Venue } from "../../game/variants/pitchLayouts";
import { type SeatedTeams } from "../../game/seating";
import { usesRustEngine } from "../../rust/engineSwitch";
import { RustGamePage } from "../../rust/RustGamePage";

type GameMode = "normal" | "sandbox" | "playground";

interface GamePageProps {
  eventBus: EventBus;
  mode?: GameMode;

  teams?: SeatedTeams;
  progressionEnabled?: boolean | undefined;
  competitionContext?: CompetitionContext | undefined;

  onlineMenu?: OnlineMatchMenuProps | undefined;

  resumed?: boolean;

  panel?: ReactNode;
  driveTask?: string;

  saveSlot?: MatchSaveRepository | undefined;
}

interface RouteState {
  team1?: Team;
  team2?: Team;
  competitionContext?: CompetitionContext;
  progressionEnabled?: boolean;
  resumeSave?: MatchSave;
  gameType?: GameType;
  venue?: Venue;
}

const SCENES: Record<GameMode, Phaser.Types.Scenes.SceneType[]> = {
  normal: [BootScene, GameScene, SandboxScene],
  sandbox: [BootScene, SandboxScene],
  playground: [BootScene, KickoffPlaygroundScene],
};

const FREE_SCENES: Record<Exclude<GameMode, "normal">, string> = {
  sandbox: "SandboxScene",
  playground: "KickoffPlaygroundScene",
};

function fixtureContextFor(
  competitionContext: CompetitionContext | undefined,
  resumeSave: MatchSave | undefined,
  routeState: RouteState
): CompetitionContext | null {
  return (
    competitionContext ??
    resumeSave?.competition ??
    routeState.competitionContext ??
    null
  );
}

function savedOrRoutedTeams(
  resumeSave: MatchSave | undefined,
  routeState: RouteState
): SeatedTeams | undefined {
  if (resumeSave) return resumeSave.teams;
  return routeState.team1 && routeState.team2
    ? [routeState.team1, routeState.team2]
    : undefined;
}

function PhaserGamePage({
  eventBus: appBus,
  mode = "normal",
  teams,
  progressionEnabled,
  competitionContext,
  onlineMenu,
  resumed,
  panel,
  driveTask,
  saveSlot,
}: GamePageProps) {
  const gameRef = useRef<Phaser.Game | null>(null);
  const { eventBus, round } = useLabReplay(gameRef, appBus, mode);
  const location = useLocation();
  const navigate = useNavigate();
  const routeState = (location.state as RouteState | null) ?? {};

  const [persistedResumeSave] = useState(() => {
    if (teams || mode !== "normal") return;
    const save = readMatchSave();
    return save && !save.computer ? save : undefined;
  });
  const resumeSave = routeState.resumeSave ?? persistedResumeSave;
  const fixtureContext = fixtureContextFor(
    competitionContext,
    resumeSave,
    routeState
  );
  const matchTeams = teams ?? savedOrRoutedTeams(resumeSave, routeState);

  useEffect(() => linkBoard(eventBus), [eventBus]);

  useEffect(() => {
    const suite = new SoundSuite(eventBus, appSound);
    suite.mount();
    return () => {
      suite.dispose();
    };
  }, [eventBus]);

  useEffect(() => {
    return () => {
      appSound.stop();
      appSound.setScene("menu");
    };
  }, []);

  useEffect(() => {
    const enableProgression =
      progressionEnabled ?? routeState.progressionEnabled ?? false;

    if (!teams && ServiceContainer.isInitialized()) {
      ServiceContainer.reset();
    }

    const container = document.querySelector<HTMLElement>("#game-container");
    const box = container?.getBoundingClientRect() ?? { width: window.innerWidth, height: window.innerHeight };
    const ratio = deviceRenderScale();
    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.WEBGL,
      width: Math.max(1, Math.round(box.width * ratio)),
      height: Math.max(1, Math.round(box.height * ratio)),
      parent: "game-container",
      backgroundColor: "#000000",
      pixelArt: true,

      audio: { noAudio: true },
      maxTextures: 1,
      disablePreFX: true,
      disablePostFX: true,
      scene: SCENES[mode],
      scale: {
        mode: Phaser.Scale.NONE,
        zoom: 1 / ratio,
        autoCenter: Phaser.Scale.NO_CENTER,
      },

      input: { activePointers: 2 },
      callbacks: { postBoot: renderOnlyOnChange },
    };

    const game = new Phaser.Game(config);
    gameRef.current = game;

    globalThis.game = game;

    game.events.once("ready", () => {
      if (mode !== "normal") {
        game.scene.start(FREE_SCENES[mode], {});
      } else if (matchTeams) {
        game.scene.start("GameScene", {
          teams: matchTeams,
          progressionEnabled: enableProgression,
          competitionContext: fixtureContext ?? undefined,
          gameType: routeState.gameType,
          venue: routeState.venue,
          resumeSave,
          autosaveEnabled: !teams,
          resumed,
        });
      } else {
        console.warn("No teams provided for game, redirecting to menu");
        navigate("/");
      }
    });

    const releaseCanvas = container ? keepCanvasFitted(game, container) : undefined;

    return () => {
      releaseCanvas?.();
      if (
        mode === "normal" &&
        !teams &&
        ServiceContainer.isInitialized() &&
        ServiceContainer.getInstance().gameService.getPhase() ===
          GamePhase.GAME_OVER
      ) {
        clearMatchSave();
      }
      if (!gameRef.current) {
        return;
      }

      gameRef.current.destroy(true);
      gameRef.current = null;
      globalThis.game = null;

      ServiceContainer.reset();
    };
  }, [
    mode,
    location.state,
    navigate,
    teams,
    progressionEnabled,
    fixtureContext,
    resumeSave,
  ]);

  return (
    <div className="w-full h-full relative">
      <LoadingScreen
        eventBus={eventBus}
        {...(matchTeams === undefined ? {} : { teams: matchTeams })}
      />

      <PitchWeather eventBus={eventBus} />
      <GameHUD
        key={round}
        eventBus={eventBus}
        mode={mode === "normal" ? "normal" : "sandbox"}
        {...(panel === undefined ? {} : { sandboxPanel: panel })}
        {...(onlineMenu === undefined ? {} : { onlineMenu })}
        driveTask={driveTask}
        saveSlot={saveSlot}
        {...(fixtureContext
          ? { leaveTo: competitionPath(fixtureContext), fixtureContext }
          : {})}
      />

    </div>
  );
}

export function GamePage(props: GamePageProps) {
  const rust = (props.mode ?? "normal") === "normal" && !props.teams && usesRustEngine();
  return rust ? <RustGamePage {...props} /> : <PhaserGamePage {...props} />;
}
