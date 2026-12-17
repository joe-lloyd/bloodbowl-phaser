import type { PlayerSprite } from "../game/elements/PlayerSprite";
import { kickoffTurnOf } from "../game/kickoff/kickRecord";
import type { GameScene } from "./GameScene";
import { GamePhase, SubPhase } from "../types/GameState";
import { GameEventNames } from "../types/events";
import { getActiveOnlineMatch } from "../network/OnlineMatch";

const DROP_COMMANDS = new Set([
  "place-player",
  "remove-player",
  "kickoff-place-player",
]);

export function subscribeBoardEvents(scene: GameScene): void {
  const subscribe = scene.subscribe.bind(scene);
  const gameService = () => scene.gameService;
  const eventBus = () => scene.eventBus;

  subscribe(GameEventNames.UI_RequestCoinFlipState, () => {
    if (
      scene.isSetupActive &&
      gameService().getSubPhase() === SubPhase.COIN_FLIP &&
      gameService().canCoinFlip()
    ) {
      eventBus().emit(GameEventNames.UI_StartCoinFlip, {
        team1: scene.team1,
        team2: scene.team2,
      });
    }
  });

  subscribe(GameEventNames.RefreshBoard, () => {
    scene.reconcileBallVisual();

    scene.playerSprites.forEach((sprite) => {
      sprite.setActivated(false);
      sprite.setTeamTurnBorder(false);
      sprite.resetOrientation();
    });
    scene.setRemoteSelection(null);
    scene.refreshDugouts();
  });

  subscribe(GameEventNames.UI_SyncBoard, (data) => {
    if (gameService().getPhase() === GamePhase.SETUP) {
      scene.refreshDugouts();
      return;
    }
    if (data?.positions) {
      scene.refreshDugouts();
      const ball = gameService().getState().balls[0].at;
      if (ball) scene.placeBallVisual(ball.x, ball.y);
    }
    scene.syncPlayerStatuses();
  });

  subscribe(GameEventNames.NetworkCommandRejected, ({ commandType }) => {
    if (DROP_COMMANDS.has(commandType)) scene.refreshDugouts();
  });

  let otherMovesDrawn = 0;
  subscribe(GameEventNames.UI_ShowOtherCoachMove, ({ from, path, ma }) => {
    otherMovesDrawn++;
    scene.pitch.clearOtherCoachTarget();
    scene.pitch.drawMovementPath([from, ...path], [], ma);
  });
  subscribe(GameEventNames.UI_ShowOtherCoachTarget, (target) => {
    scene.pitch.markOtherCoachTarget(target);
  });
  const clearOtherCoachTarget = () => {
    scene.pitch.clearOtherCoachTarget();
  };
  subscribe(GameEventNames.ActionResolved, clearOtherCoachTarget);
  subscribe(GameEventNames.BlockResultChosen, ({ defenderId }) => {
    const square = gameService().getPlayerById(defenderId)?.gridPosition;
    if (square) scene.pitch.clearOtherCoachTargetAt(square);
  });
  subscribe(GameEventNames.UI_ResumeBlitzMove, clearOtherCoachTarget);
  subscribe(GameEventNames.TurnStarted, clearOtherCoachTarget);
  subscribe(GameEventNames.GameStateRestored, clearOtherCoachTarget);
  subscribe(GameEventNames.RemoteSelectionChanged, ({ playerId }) => {
    if (playerId === null) clearOtherCoachTarget();
  });
  subscribe(GameEventNames.UI_OtherCoachMoveResolved, ({ playerId }) => {
    const drawn = otherMovesDrawn;
    void scene.playerSettled(playerId).then(() => {
      if (drawn === otherMovesDrawn) scene.pitch.clearPath();
    });
  });

  subscribe(GameEventNames.Touchdown, (data) => {
    scene.playerSprites.forEach((sprite) => {
      const p = sprite.getPlayer();
      if (p.teamId === data.teamId && p.gridPosition) {
        sprite.playCelebrateAnimation();
      }
    });
  });

  subscribe(GameEventNames.KORecoveryRolled, (data) => {
    const player = gameService().getPlayerById(data.playerId);
    const name = player?.playerName ?? data.playerId;
    eventBus().emit(GameEventNames.UI_LogEntry, {
      category: "drive",
      headline: data.recovered ? `${name} recovers!` : `${name} still out`,
      detail: data.recovered
        ? "Shakes it off and returns to the Reserves."
        : "Still out cold.",
      roll: data.roll,
      ...(player && { teamId: player.teamId }),
    });
  });
}

export function subscribeTurnMarkers(scene: GameScene): void {
  const subscribe = scene.subscribe.bind(scene);
  const sprites = () => scene.playerSprites;

  let stopCue: (() => void) | undefined;
  subscribe(GameEventNames.UI_PitchSpeaker, id => {
    stopCue?.();
    const speaker: PlayerSprite | undefined = id ? sprites().get(id) : undefined;
    stopCue = speaker ? speaker.signalSpeech() : undefined;
  });

  subscribe(GameEventNames.PlayerActivated, (playerId: string) => {
    const sprite = sprites().get(playerId);
    if (sprite) {
      sprite.setActivated(true);
    }
  });

  subscribe(GameEventNames.TurnStarted, (turnData) => {
    const onlineMatch = getActiveOnlineMatch();
    sprites().forEach((sprite) => {
      sprite.setActivated(false);
      const isMyTeam =
        !onlineMatch || sprite.getPlayer().teamId === onlineMatch.myTeamId;
      sprite.setTeamTurnBorder(
        sprite.getPlayer().teamId === turnData.teamId && isMyTeam
      );
    });

    scene.gameplayController.deselectPlayer();

    scene.setRemoteSelection(null);
  });

  subscribe(GameEventNames.TurnEnded, () => {
    sprites().forEach((sprite) => {
      sprite.setTeamTurnBorder(false);
    });
  });

  const markKickoffTurn = () => {
    const state = scene.gameService.getState();
    const { turn } = state;
    const online = getActiveOnlineMatch();
    const mine = !online || online.myTeamId === turn.teamId;
    sprites().forEach((sprite) => {
      const { id } = sprite.getPlayer();
      sprite.setActivated(turn.activatedPlayerIds.has(id));
      sprite.setTeamTurnBorder(
        mine && kickoffTurnOf(state)?.playerIds.includes(id) === true
      );
    });
    scene.setRemoteSelection(null);
  };
  subscribe(GameEventNames.KickoffTurnStarted, markKickoffTurn);
  subscribe(GameEventNames.KickoffTurnEnded, markKickoffTurn);

  subscribe(GameEventNames.RemoteSelectionChanged, ({ playerId }) => {
    scene.setRemoteSelection(playerId);
  });
}
