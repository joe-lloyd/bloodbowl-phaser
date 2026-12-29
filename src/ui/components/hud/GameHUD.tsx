import { kickoffTurnOf } from "../../../game/kickoff/kickRecord";
import { songForPitch } from "../../../data/songs";
import type { PitchLighting } from "../../../game/presentation/matchStyle";
import { PushChoicePrompt } from "./PushChoicePrompt";
import { BiteTargetPrompt } from "./BiteTargetPrompt";
import React, { type ReactNode, useContext, useState, useEffect } from "react";
import { MatchExitContext } from "./matchExit";
import type { EventBus } from "../../../services/EventBus";
import { useEventBus } from "../../hooks/useEventBus";
import { ServiceContainer } from "../../../services/ServiceContainer";
import { TurnCatchUpCard } from "./TurnCatchUpCard";
import { HalfTimeCard } from "./HalfTimeCard";
import "./matchControls.css";
import "./matchDecisions.css";
import { TurnIndicator } from "./TurnIndicator";
import { MatchStrip, WeatherNote } from "./MatchStrip";
import { ScoreBoard } from "./ScoreBoard";
import { EndTurnButton } from "./EndTurnButton";
import { KeyList } from "./KeyList";
import { PadHints } from "../../pad/PadHints";
import { usePad } from "../../pad/padStore";
import { Announcer } from "./Announcer";
import { GamePhase } from "../../../types/GameState";
import { GameEventNames } from "../../../types/events";

import { CoinFlipOverlay } from "./CoinFlipOverlay";
import { WeatherOverlay } from "./WeatherOverlay";
import { RollBanner } from "./RollBanner";
import { KickoffTableDialog } from "./KickoffTableDialog";
import { SetupControls } from "./SetupControls";
import { TargetRollPreview } from "./RollPreviews";
import { ConfirmationModal } from "./ConfirmationModal";

import { PlayerActionMenu } from "./PlayerActionMenu";
import { DiceLog } from "./DiceLog";
import { PlayerInfoPanel } from "./PlayerInfoPanel";
import { BlockDiceDialog } from "./BlockDiceDialog";
import { FollowUpDialog } from "./FollowUpDialog";
import { RerollDialog } from "./RerollDialog";
import { ReactionDialog } from "./ReactionDialog";
import { SentOffCard } from "./SentOffCard";
import { FoulAssistsDialog } from "./FoulAssistsDialog";
import { CrossAssistPrompt } from "./CrossAssistPrompt";
import { ReserveMovePrompt } from "./ReserveMovePrompt";
import { ApothecaryDialog } from "./ApothecaryDialog";
import { InducementChoiceDialog } from "./InducementChoiceDialog";
import { InterceptionDialog } from "./InterceptionDialog";
import { TurnoverOverlay } from "./TurnoverOverlay";
import { OtherCoachPrompt } from "./OtherCoachPrompt";
import { HUDLayout } from "./HUDLayout";
import { KickAimHint, MovePlanBar, PhoneNotice } from "./MovePlanBar";
import { ActionPlanCard } from "./ActionPlanCard";
import { FullscreenButton } from "./FullscreenButton";
import { goFullscreen, useFullscreenOffer } from "./fullscreen";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { PHONE_QUERY } from "../../../game/presentation/phoneLayout";
import { DiceTray } from "./DiceTray";
import { SandboxTools } from "./PauseLab";
import { SoundToggle } from "./SoundToggle";
import { getActiveOnlineMatch } from "../../../network/OnlineMatch";
import { MatchResultsScreen } from "./MatchResultsScreen";
import { PlacingsScreen } from "./PlacingsScreen";
import { useNavigate } from "react-router-dom";
import { type CompetitionContext } from "../../../competition/types";
import {
  clearMatchSave,
  type MatchSaveRepository,
} from "../../../game/persistence/MatchSaveRepository";
import { activeLayout } from "../../../game/variants/activeMatch";
import { KickoffEventOverlay } from "./KickoffEventOverlay";
import { MatchOptionsMenu } from "./MatchOptionsMenu";
import {
  computeMatchOptionsMenu,
  type MatchOptionsMenuActionEntry,
  type MatchOptionsMenuActionId,
  type MatchOptionsMenuContext,
  type MatchOptionsMenuEntry,
} from "./computeMatchOptionsMenu";
import type { ConnectionState } from "../../../firebase/lobby";
import type { TurnSpend } from "../../../game/rules/turnSpend";

const DECISION_DOCK = {
  OtherCoachPrompt,
  BlockDiceDialog,
  PushChoicePrompt,
  FollowUpDialog,
  RerollDialog,
  ReactionDialog,
  SentOffCard,
  FoulAssistsDialog,
  CrossAssistPrompt,
  ReserveMovePrompt,
  BiteTargetPrompt,
  ApothecaryDialog,
  InducementChoiceDialog,
  InterceptionDialog,
  ConfirmationModal,
};

export interface OnlineMatchMenuProps {
  role: "host" | "guest";
  opponentName: string;
  connection: ConnectionState;
  endRequest: "none" | "mine" | "theirs";
  onSaveAndExit: () => void;
  onRequestEndMatch: () => void;
  onCancelEndMatch: () => void;
  onForceAbandon: () => void;
  onReconnect: () => void;
}

interface GameHUDProps {
  eventBus: EventBus;
  mode?: "normal" | "sandbox";

  sandboxPanel?: ReactNode;
  onlineMenu?: OnlineMatchMenuProps;

  leaveTo?: string;
  fixtureContext?: CompetitionContext;

  driveTask?: string | undefined;
  saveSlot?: MatchSaveRepository | undefined;
}

const FULL_SCREEN: MatchOptionsMenuActionEntry = { id: "full-screen", label: "Full screen" };

function OptionsMenu({ entries, ...menu }: React.ComponentProps<typeof MatchOptionsMenu>) {
  const offered = useFullscreenOffer();
  return <MatchOptionsMenu {...menu} entries={offered ? [FULL_SCREEN, ...entries] : entries} />;
}

function enterFullScreen(): void {
  void goFullscreen();
}

const FIXTURE_MENU: MatchOptionsMenuEntry[] = [
  { id: "return-to-menu", label: "Leave career", description: "Resume this fixture from Career on the Play page." },
  {
    id: "abandon-match", label: "Abandon fixture", description: "Delete this match and play the fixture again.", destructive: true,
    confirm: {
      title: "Abandon this fixture?",
      message: "This deletes the match so far. The fixture starts again from kick-off.",
      confirmLabel: "Abandon fixture",
      cancelLabel: "Keep playing",
    },
  },
];

function matchOver(context: MatchOptionsMenuContext) {
  return context.kind === "local" && context.matchOver;
}

function driveMenu(context: MatchOptionsMenuContext, task: string | undefined, fixture: boolean): MatchOptionsMenuEntry[] {
  if (!task) return computeMatchOptionsMenu(context);
  const objective = { type: "panel" as const, id: "objective", render: () => <p className="p-3 text-sm text-white">{task}</p> };
  const choices = matchOver(context) ? FIXTURE_MENU.slice(0, 1) : FIXTURE_MENU;
  return fixture ? [objective, ...choices] : [
    objective,
    { id: "return-to-menu", label: "Leave career", description: "Restart this drive from Career on the Play page." },
  ];
}

function useDriveMenu(context: MatchOptionsMenuContext, task: string | undefined) {
  return driveMenu(context, task, useContext(MatchExitContext) !== null);
}

function menuContextOf(mode: GameHUDProps["mode"], online: OnlineMatchMenuProps | undefined, phase: GamePhase): MatchOptionsMenuContext {
  if (mode === "sandbox") return { kind: "sandbox" };
  if (!online) return { kind: "local", matchOver: phase === GamePhase.GAME_OVER };
  const { role, opponentName, connection, endRequest } = online;
  return { kind: "online", role, opponentName, connection, endRequest };
}

interface TurnData {
  turnNumber: number | null;
  activeTeamName: string | null;
  activeTeamId: string | null;
  isTeam1Active: boolean | null;
  phase: GamePhase;
  spend: TurnSpend | null;
}

const handleEndTurn = () => {
  if (getActiveOnlineMatch()?.mayAct() === false) return;
  const container = ServiceContainer.getInstance();
  container.gameService.endTurn();
};

export const GameHUD: React.FC<GameHUDProps> = ({
  eventBus,
  mode = "normal",
  sandboxPanel = <SandboxTools eventBus={eventBus} />,
  onlineMenu,
  leaveTo,
  fixtureContext,
  driveTask,
  saveSlot,
}) => {
  const navigate = useNavigate();
  const phone = useMediaQuery(PHONE_QUERY);
  const pad = usePad();

  const [drawer, setDrawer] = useState<"log" | "sandbox" | null>(null);
  const [kickoffTurn, setKickoffTurn] = useState<string | null>(null);
  const [turnData, setTurnData] = useState<TurnData>({
    turnNumber: null,
    activeTeamName: null,
    activeTeamId: null,
    isTeam1Active: null,
    phase: mode === "normal" ? GamePhase.SETUP : GamePhase.SANDBOX_IDLE,
    spend: null,
  });

  useEffect(() => {
    const initHUD = () => {
      try {
        if (!ServiceContainer.isInitialized()) {
          setTimeout(initHUD, 100);
          return;
        }

        const container = ServiceContainer.getInstance();
        const state = container.gameService.getState();
        if (state) {
          const activeTeamId = state.activeTeamId;
          const activeTeam =
            activeTeamId === null
              ? null
              : container.gameService.getTeam(activeTeamId);
          const team1 =
            container.gameService.getTeam(state.turn.teamId) || activeTeam;

          if (activeTeam) {
            setTurnData({
              turnNumber: state.turn.turnNumber,
              activeTeamName: activeTeam.name,
              activeTeamId: activeTeam.id,
              isTeam1Active: activeTeamId === team1?.id,
              phase: state.phase,
              spend: state.turn.spend,
            });
          }
        }
      } catch (error) {
        console.error("GameService not ready yet, retrying...", error);
        setTimeout(initHUD, 200);
      }
    };

    initHUD();
  }, []);

  useEventBus(eventBus, GameEventNames.PhaseChanged, (data) => {
    setTurnData((prev) => ({ ...prev, phase: data.phase }));
  });

  const showTurn = (turn: { teamId: string; turnNumber: number }) => {
    const container = ServiceContainer.getInstance();
    const activeTeam = container.gameService.getTeam(turn.teamId);

    if (!activeTeam) return;
    const state = container.gameService.getState();
    setTurnData({
      turnNumber: turn.turnNumber,
      activeTeamName: activeTeam.name,
      activeTeamId: activeTeam.id,
      isTeam1Active: turn.teamId === "team1",
      phase: state.phase,
      spend: state.turn.spend,
    });
  };
  useEventBus(eventBus, GameEventNames.TurnStarted, showTurn);
  const showKickoffTurn = () => {
    const state = ServiceContainer.getInstance().gameService.getState();
    setKickoffTurn(kickoffTurnOf(state)?.event ?? null);
    showTurn(state.turn);
  };
  useEventBus(eventBus, GameEventNames.KickoffTurnStarted, showKickoffTurn);
  useEventBus(eventBus, GameEventNames.KickoffTurnEnded, showKickoffTurn);
  useEventBus(eventBus, GameEventNames.GameStateRestored, (state) => {
    setKickoffTurn(kickoffTurnOf(state)?.event ?? null);
    showTurn(state.turn);
  });

  useEventBus(eventBus, GameEventNames.TurnDataUpdated, (updatedTurn) => {
    setTurnData((prev) => ({
      ...prev,
      spend: updatedTurn.spend,
    }));
  });

  const [ground, setGround] = useState<{ pitchHasSong: boolean; lighting: PitchLighting }>({
    pitchHasSong: false,
    lighting: "day",
  });
  useEventBus(eventBus, GameEventNames.UI_PitchReady, ({ pitch, lighting }) => {
    setGround({ pitchHasSong: songForPitch(pitch) !== undefined, lighting });
  });
  useEventBus(eventBus, GameEventNames.KickoffStarted, () => {
    setTurnData((prev) => ({
      ...prev,
      phase: GamePhase.KICKOFF,
    }));
  });

  const menuEntries: MatchOptionsMenuEntry[] = [
    ...useDriveMenu(menuContextOf(mode, onlineMenu, turnData.phase), driveTask),
    { type: "panel", id: "sound-settings", render: () => <SoundToggle showTrack={!ground.pitchHasSong} /> },

    ...(phone ? [{ type: "panel" as const, id: "weather", render: () => <WeatherNote /> }] : []),
    ...(phone && !pad.awake ? [] : [{ type: "panel" as const, id: "keys", render: () => <KeyList /> }]),
  ];

  const reportMenuActionFailed = (error: unknown) => {
    console.error("[MatchOptionsMenu] action failed:", error);
    eventBus.emit(
      GameEventNames.UI_Notification,
      "That didn't go through — you're still in the match. Try again."
    );
  };

  const menuActions: Record<MatchOptionsMenuActionId, () => void> = {
    "exit-sandbox": () => navigate("/"),
    "return-to-menu": () => navigate("/"),
    "abandon-match": () => {
      navigate("/");
      clearMatchSave(saveSlot);
    },
    "save-and-exit": () => onlineMenu?.onSaveAndExit(),
    "leave-match": () => onlineMenu?.onSaveAndExit(),
    "request-end-match": () => onlineMenu?.onRequestEndMatch(),
    "cancel-end-match": () => onlineMenu?.onCancelEndMatch(),
    "force-abandon": () => onlineMenu?.onForceAbandon(),
    reconnect: () => onlineMenu?.onReconnect(),
    "respond-end-match": () => {},
    "connection-status": () => {},
    "full-screen": enterFullScreen,
  };

  const handleMenuSelect = (id: MatchOptionsMenuActionId) => {
    try {
      menuActions[id]();
    } catch (error) {
      reportMenuActionFailed(error);
    }
  };

  const decisionDock = (
    <div
      data-testid="decision-dock"
      className="w-full max-h-[calc(100dvh-3rem)] overflow-y-auto hud-scroll empty:hidden [&>[data-decision-dialog]:not(:last-child)]:hidden"
    >
      {Object.entries(DECISION_DOCK).map(([name, Dialog]) => (
        <Dialog key={name} eventBus={eventBus} />
      ))}
    </div>
  );

  const fullTime = turnData.phase === GamePhase.GAME_OVER;
  const pairMatch = activeLayout().frames.length === 2;
  const takeovers = (
    <>
      <DiceTray eventBus={eventBus} />
      {!phone && <RollBanner eventBus={eventBus} />}

      <WeatherOverlay eventBus={eventBus} />
      {turnData.phase === GamePhase.KICKOFF && <KickAimHint eventBus={eventBus} phone={phone} />}
      <KickoffTableDialog eventBus={eventBus} />
      <CoinFlipOverlay eventBus={eventBus} />

      {!phone && <TargetRollPreview eventBus={eventBus} />}
      <TurnoverOverlay eventBus={eventBus} />
      <PlacingsScreen visible={fullTime && !pairMatch} />
      <MatchResultsScreen
        visible={fullTime && pairMatch}
        {...(leaveTo === undefined ? {} : { leaveTo: leaveTo })}
        {...(fixtureContext === undefined
          ? {}
          : { fixtureContext: fixtureContext })}
      />

      <Announcer eventBus={eventBus} showHalftime={false} />
    </>
  );

  if (phone) {
    const phoneBarButton =
    "hud-slab flex h-11 items-center px-3 font-hud-label text-hud-sm font-bold uppercase tracking-[0.08em] text-hud-bone aria-expanded:border-hud-gold aria-expanded:text-hud-gold";
    return (
      <HUDLayout
        phone
        topLeft={
          <>
            <div
              className={
                drawer === "log"
                  ? "h-[min(60dvh,420px)] w-full shrink-0"
                  : "hidden"
              }
            >
              <DiceLog eventBus={eventBus} />
            </div>
            <HalfTimeCard eventBus={eventBus} />
            <TurnCatchUpCard eventBus={eventBus} />
          </>
        }
        topRight={
          <>
            {mode === "sandbox" && (
              <div className={drawer === "sandbox" ? "w-full" : "hidden"}>
                {sandboxPanel}
              </div>
            )}
            <KickoffEventOverlay eventBus={eventBus} />
          </>
        }
        bottomRight={
          <>
            <SetupControls eventBus={eventBus} compact />
            <div
              className="phone-bottom-bar fixed left-1/2 flex w-max max-w-[96vw] -translate-x-1/2 pointer-events-none z-[55]"
              data-hud-panels=""
              data-pad-commands=""
            >
              <MovePlanBar
                eventBus={eventBus}
                phase={turnData.phase}
                activeTeamId={turnData.activeTeamId}
              />
            </div>
            <div className="phone-commands flex w-fit max-w-full min-h-0 flex-col items-end [&:has(>[data-testid=decision-dock]:not(:empty))]:w-full [&:has([data-decision-dialog])_.decision-actions]:hidden">
              <PlayerInfoPanel eventBus={eventBus} phone />
              {decisionDock}
              <div data-pad-commands="" className="decision-actions relative flex w-fit min-w-[112px] flex-col items-end gap-2">
                <PlayerActionMenu
                  eventBus={eventBus}
                  turnData={turnData}
                  compact
                />
                <EndTurnButton
                  phase={turnData.phase}
                  kickoffTurn={kickoffTurn}
                  activeTeamId={turnData.activeTeamId}
                  onClick={handleEndTurn}
                  hold
                />
              </div>
            </div>
          </>
        }
        overlays={
          <>
            <div
              className="phone-top-bar pointer-events-none absolute z-50"
              data-hud-panels=""
            >
              <div className="pointer-events-auto flex gap-2">
                <OptionsMenu
                  compact
                  entries={menuEntries}
                  onSelect={handleMenuSelect}
                />
                <button
                  type="button"
                  data-testid="dice-log-toggle"
                  aria-expanded={drawer === "log"}
                  onClick={() => {
                    setDrawer(drawer === "log" ? null : "log");
                  }}
                  className={phoneBarButton}
                >
                  Log
                </button>
              </div>
              <div
                className="phone-score flex min-w-0 flex-col items-start"
                data-hud-frame="top"
              >
                <ScoreBoard eventBus={eventBus} compact />
                <div className="phone-strip">
                  <MatchStrip eventBus={eventBus} lighting={ground.lighting}>
                    <TurnIndicator
                      turnNumber={turnData.turnNumber}
                      phase={turnData.phase}
                    />
                  </MatchStrip>
                </div>
              </div>
              <div className="pointer-events-auto flex gap-2">
                {mode === "sandbox" && (
                  <button
                    type="button"
                    data-testid="sandbox-toggle"
                    aria-expanded={drawer === "sandbox"}
                    onClick={() => {
                      setDrawer(drawer === "sandbox" ? null : "sandbox");
                    }}
                    className={phoneBarButton}
                  >
                    Scenario
                  </button>
                )}
                <FullscreenButton />
              </div>
            </div>
            <div className="phone-notice-bar absolute left-1/2 -translate-x-1/2 pointer-events-none z-40">
              <PhoneNotice eventBus={eventBus} />
            </div>
            {takeovers}
          </>
        }
      />
    );
  }

  return (
    <HUDLayout
      topLeft={
        <>
          <HalfTimeCard eventBus={eventBus} />
          <TurnCatchUpCard eventBus={eventBus} />
        </>
      }
      topRight={
        <>
          <div className="pointer-events-auto">
            <OptionsMenu
              entries={menuEntries}
              onSelect={handleMenuSelect}
            />
          </div>
          {mode === "sandbox" && sandboxPanel}
          <KickoffEventOverlay eventBus={eventBus} />
        </>
      }
      bottomLeft={
        <>
          <PlayerInfoPanel eventBus={eventBus} />
          <DesktopLog eventBus={eventBus} phase={turnData.phase} kickoffTurn={kickoffTurn} />
        </>
      }
      bottomRight={
        <>
          <SetupControls eventBus={eventBus} />
          <div className="w-full min-h-0 [&:has([data-decision-dialog])_.decision-actions]:hidden">
            {decisionDock}
            <div data-pad-commands="" className="decision-actions flex w-full flex-col gap-3">
              <ActionPlanCard eventBus={eventBus} />
              <PlayerActionMenu eventBus={eventBus} turnData={turnData} />
              <EndTurnButton
                phase={turnData.phase}
                kickoffTurn={kickoffTurn}
                activeTeamId={turnData.activeTeamId}
                onClick={handleEndTurn}
              />
            </div>
          </div>
        </>
      }
      overlays={
        <>
          <div
            className="absolute top-3 left-1/2 -translate-x-1/2 pointer-events-none z-50 flex flex-col items-center"
            data-hud-panels=""
            data-hud-frame="top"
          >
            <ScoreBoard eventBus={eventBus} />
            <MatchStrip eventBus={eventBus} lighting={ground.lighting}>
              <TurnIndicator
                turnNumber={turnData.turnNumber}
                phase={turnData.phase}
              />
            </MatchStrip>
          </div>

          {takeovers}
          <PadHints />
        </>
      }
    />
  );
};

function DesktopLog({ eventBus, phase, kickoffTurn }: {
  eventBus: EventBus;
  phase: GamePhase;
  kickoffTurn: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const opening = phase === GamePhase.SETUP || (phase === GamePhase.KICKOFF && !kickoffTurn);
  const compact = opening && getActiveOnlineMatch()?.kind !== "online";
  return (
    <div className={compact && !expanded ? "opening-log" : "min-h-[160px] w-full flex-[0_1_50vh]"}>
      <DiceLog
        eventBus={eventBus}
        controls={compact && (
          <button type="button" className="opening-log-toggle" aria-expanded={expanded}
            onClick={() => { setExpanded(!expanded); }}>
            {expanded ? "Shrink" : "Expand"}
          </button>
        )}
      />
    </div>
  );
}
