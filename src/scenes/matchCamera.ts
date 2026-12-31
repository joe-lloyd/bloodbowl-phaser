import type { CameraController } from "../game/controllers/camera/CameraController";
import type { CameraPitch } from "../game/controllers/camera/cameraPorts";
import { GamePhase } from "../types/GameState";
import { isTurnRunning } from "../game/kickoff/kickoffTurn";
import type { GameEventMap } from "../services/EventBus";
import { GameEventNames, type GameEvents } from "../types/events";
import { PlayerStatus } from "../types/Player";
import { PassController } from "../game/controllers/PassController";
import { activeLayout } from "../game/variants/activeMatch";
import { PHONE_QUERY, matchesMedia } from "../game/presentation/phoneLayout";
import { withPushSquare, type BlockPair } from "./actionOnScreen";
import { isInsideLayout } from "../game/variants/pitchLayouts";
import { seatOf, seatTeams } from "../game/seating";
import { blockOf } from "../game/rules/frames";
import { shortThrowAims } from "../game/rules/throwTeammate";
import type { Team } from "../types/Team";
import type { IGameService } from "../services/interfaces/IGameService";

interface Square {
  x: number;
  y: number;
}

type CameraGameService = Pick<IGameService,
  "getState" | "getPlayerById" | "getKickoffEventStep" | "getTeammates" | "getAvailableMovements">;

interface WatchedScene {
  subscribe<K extends keyof GameEventMap>(event: K, handler: (data: GameEventMap[K]) => void): void;
  gameService: CameraGameService;
  playerSprites: ReadonlyMap<string, object>;
  ballSprite: object | null;
  isSetupActive: boolean;
  dugouts: ReadonlyMap<string, { getBounds(): { x: number; y: number }[] }>;
  teams: readonly Team[];
  cameraController: CameraController;
  pitch: CameraPitch;
  gameplayController: {
    currentActionMode: string | null;
    selectedPlayerId: string | null;
    waypoints: { x: number; y: number }[];
  };
}

const OPENING_MOVE_MS = 900;

const onPhone = () => matchesMedia(PHONE_QUERY);

function squaresOf(scene: WatchedScene, playerIds: readonly string[]) {
  return playerIds.flatMap((id) => {
    const square = scene.gameService.getPlayerById(id)?.gridPosition;
    return square ? [square] : [];
  });
}

export function followMatchWithCamera(scene: WatchedScene): void {
  const subscribe = scene.subscribe.bind(scene);
  const camera = () => scene.cameraController;
  const gameService = () => scene.gameService;

  let choosingInterceptor = false;
  let nextPlayerChoice:
    | GameEvents[typeof GameEventNames.Camera_ChooseNextPlayer]
    | null = null;
  const frameNextChoice = () => {
    const intent = nextPlayerChoice;
    if (!intent) return;
    const state = gameService().getState();
    if (
      state.activeTeamId !== intent.teamId ||
      !isTurnRunning(state)
    ) {
      nextPlayerChoice = null;
      return;
    }

    if (
      state.activePlayer ||
      !state.turn.activatedPlayerIds.has(intent.playerId)
    )
      return;
    nextPlayerChoice = null;
    const squares = teamSquares(scene, intent.teamId, true);
    if (squares.length > 0) camera().fitSquares(squares, 420);
  };
  subscribe(GameEventNames.DecisionRequested, (request) => {
    if (request.type !== "interception") return;
    choosingInterceptor = true;
    const squares = squaresOf(
      scene,
      request.candidates.map(({ playerId }) => playerId)
    );
    camera().release();
    camera().focusSquares(squares);
  });
  subscribe(GameEventNames.DecisionResolved, ({ type }) => {
    if (type === "interception") choosingInterceptor = false;
  });
  subscribe(GameEventNames.InterceptionAttempted, ({ interceptorId }) => {
    const square = gameService().getPlayerById(interceptorId)?.gridPosition;
    if (square) camera().focusSquare(square.x, square.y);
  });

  subscribe(GameEventNames.Camera_TrackBall, ({ playerId }) => {
    if (choosingInterceptor) return;
    const target = playerId
      ? scene.playerSprites.get(playerId)
      : scene.ballSprite;
    if (target) camera().follow(target);
  });
  subscribe(GameEventNames.Camera_Reset, (data) => {
    camera().release();
    camera().overview(data.duration || 800);
  });
  subscribe(GameEventNames.PlayerSelected, ({ player }) => {
    if (player) nextPlayerChoice = null;
    if (!player?.gridPosition || scene.isSetupActive || choosingInterceptor)
      return;
    if (gameService().getKickoffEventStep()) return;
    camera().release();

    if (!isTurnRunning(gameService().getState())) {
      camera().overview();
      return;
    }
    frameReach(scene, player.id, player.gridPosition);
  });
  subscribe(
    GameEventNames.KickoffEventStepStarted,
    ({ teamId, landingSquare }) => {
      const squares = teamSquares(scene, teamId);
      if (landingSquare) squares.push(landingSquare);
      camera().release();
      camera().fitSquares(squares, 420);
    }
  );
  subscribe(GameEventNames.PlayerMoved, ({ playerId, to }) => {
    if (scene.isSetupActive || choosingInterceptor) return;
    frameReach(scene, playerId, to, 900);
  });
  const frameOnPhone = (points: { x: number; y: number }[]) => {
    if (!onPhone()) return;
    camera().release();
    camera().fitPoints(points, OPENING_MOVE_MS);
  };
  subscribe(GameEventNames.Camera_ShowTeam, ({ teamId }) => {
    frameOnPhone(scene.dugouts.get(teamId)?.getBounds() ?? []);
  });
  subscribe(GameEventNames.UI_ShowSetupControls, ({ activeTeam }) => {
    if (!onPhone()) return;
    camera().forgetCoachZoom();
    camera().fitPoints(setupPoints(scene, activeTeam.id), OPENING_MOVE_MS);
  });
  const framePair = (pair: BlockPair) => {
    const squares = squaresOf(scene, [pair.attackerId, pair.defenderId]);
    if (!onPhone()) {
      scene.cameraController.keepInView(withPushSquare(squares));
      return;
    }
    camera().release();
    camera().focusSquares(squares);
  };
  subscribe(GameEventNames.UI_BlockDialog, framePair);
  subscribe(GameEventNames.BlockDiceRolled, framePair);
  subscribe(GameEventNames.PhaseChanged, ({ phase }) => {
    if (phase === GamePhase.SETUP && !onPhone()) scene.cameraController.reset();
  });
  subscribe(GameEventNames.KickoffStarted, () => {
    frameOnPhone(
      teamSquares(scene).map((square) =>
        scene.pitch.getPixelPosition(square.x, square.y)
      )
    );
  });

  let restored = false;

  let previousTeamId = gameService().getState().activeTeamId;
  subscribe(GameEventNames.GameStateRestored, (state) => {
    restored = true;
    nextPlayerChoice = null;
    previousTeamId = state.activeTeamId;
    choosingInterceptor = false;
    scene.cameraController.reset();
  });
  subscribe(GameEventNames.TurnStarted, ({ teamId }) => {
    nextPlayerChoice = null;
    choosingInterceptor = false;
    camera().release();
    const handoff = previousTeamId !== null && previousTeamId !== teamId;
    previousTeamId = teamId;
    if (restored) {
      restored = false;
      camera().overview();
      return;
    }
    const next = teamSquares(scene, teamId);
    if (handoff) camera().handoff(teamSquares(scene), next);
    else if (next.length > 0) camera().fitSquares(next, 650);
    else camera().overview();
  });

  let aimingStep: string | null = null;
  subscribe(GameEventNames.UI_UpdateActionSteps, ({ currentStepId }) => {
    const aim = throwAim(scene, currentStepId);
    const step = aim ? currentStepId : null;
    if (step === aimingStep) return;
    aimingStep = step;
    if (aim) camera().focusSquares(aim);
  });

  subscribe(GameEventNames.Camera_ChooseNextPlayer, (intent) => {
    if (choosingInterceptor) return;
    camera().release();
    nextPlayerChoice = intent;
    frameNextChoice();
  });
  subscribe(GameEventNames.ActionResolved, ({ playerId }) => {
    if (nextPlayerChoice?.playerId === playerId) frameNextChoice();
  });
  subscribe(GameEventNames.NetworkCommandRejected, () => {
    nextPlayerChoice = null;
  });
}

function throwAim(scene: WatchedScene, stepId: string): Square[] | null {
  const plan = scene.gameplayController;
  const teamMate = stepId === "throw" && plan.currentActionMode === "throwTeamMate";
  const id = plan.selectedPlayerId;
  const from = id ? (plan.waypoints.at(-1) ?? scene.gameService.getPlayerById(id)?.gridPosition) : undefined;
  if ((stepId !== "pass" && !teamMate) || !id || !from) return null;
  if (teamMate) return [from, ...shortThrowAims(from)];
  const receivers = scene.gameService
    .getTeammates(id)
    .flatMap((p) =>
      p.status === PlayerStatus.ACTIVE &&
      p.gridPosition &&
      PassController.rangeValue(from, p.gridPosition) !== null
        ? [p.gridPosition]
        : []
    );
  return [from, ...receivers];
}

function teamSquares(scene: WatchedScene, teamId?: string, eligibleOnly = false) {
  const state = scene.gameService.getState();
  return scene.teams.flatMap((team) => team.players).flatMap((p) => {
    const square = p.gridPosition;
    return square &&
      isInsideLayout(activeLayout(), square) &&
      (!teamId || p.teamId === teamId) &&
      (!eligibleOnly ||
        ((p.status === PlayerStatus.ACTIVE ||
          p.status === PlayerStatus.PRONE) &&
          !state.turn.activatedPlayerIds.has(p.id)))
      ? [square]
      : [];
  });
}

function setupPoints(scene: WatchedScene, teamId: string) {
  const { frame } = seatOf(seatTeams(scene.teams, activeLayout()), teamId);
  const zone = blockOf(
    frame,
    { min: 0, max: frame.arm.scrimmage },
    frame.arm.setupAcross
  );
  const corners = [
    zone.min,
    { x: zone.max.x, y: zone.min.y },
    { x: zone.min.x, y: zone.max.y },
    zone.max,
  ].map((square) => scene.pitch.getPixelPosition(square.x, square.y));
  return [...corners, ...(scene.dugouts.get(teamId)?.getBounds() ?? [])];
}

function frameReach(
  scene: WatchedScene,
  playerId: string,
  from: { x: number; y: number },
  duration?: number
): void {
  const reach = scene.gameService.getAvailableMovements(playerId);
  scene.cameraController.focusSquares([from, ...reach], duration);
}
