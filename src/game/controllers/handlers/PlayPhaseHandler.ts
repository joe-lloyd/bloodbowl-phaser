import type { ActionCommandService } from "./actionCommands";
import type { PlayScene } from "./scenePorts";
import Phaser from "phaser";
import { type PhaseHandler } from "./PhaseHandler";
import { type GameEventMap, type IEventBus } from "../../../services/EventBus";
import { GameEventNames } from "../../../types/events";
import { registerActionCommands } from "./actionCommands";
import { CARRIED_HEIGHT } from "../../elements/BallSprite";
import { ISO } from "../../elements/GridUtils";
import { PLAYER_DEPTH } from "../../elements/PlayerSprite";
import { ActionPresentation, facingDirection } from "./actionPresentation";

export class PlayPhaseHandler implements PhaseHandler {
  private unsubscribes: (() => void)[] = [];
  private actions: ActionPresentation | null = null;

  private ballMoves = 0;

  private scene: PlayScene;
  private gameService: ActionCommandService;
  private eventBus: IEventBus;
  constructor(
    scene: PlayScene,
    gameService: ActionCommandService,
    eventBus: IEventBus
  ) {
    this.scene = scene;
    this.gameService = gameService;
    this.eventBus = eventBus;
  }

  enter(): void {
    console.log("[PlayPhaseHandler] Entering Play Phase");
    this.actions = new ActionPresentation(this.scene, this.eventBus);
    this.setupListeners();
    this.scene.startPlayPhase();
    this.scene.reconcileBallVisual();
  }

  exit(): void {
    this.settleBall();
    this.scene.pitch.clearOtherCoachTarget();
    this.removeListeners();
    this.actions?.dispose();
    this.actions = null;
  }

  private settleBall(): void {
    this.ballMoves++;
    this.scene.pitch.clearBallLanding();
  }

  private register<K extends keyof GameEventMap>(
    event: K,
    handler: (data: GameEventMap[K]) => void
  ): void {
    this.eventBus.on(event, handler);
    this.unsubscribes.push(() => {
      this.eventBus.off(event, handler);
    });
  }

  private removeListeners(): void {
    for (const unsubscribe of this.unsubscribes) {
      unsubscribe();
    }
    this.unsubscribes = [];
  }

  private setupListeners(): void {
    this.register(GameEventNames.TurnStarted, (turn) => {
      this.scene.refreshDugouts();
      this.eventBus.emit(
        GameEventNames.UI_Notification,
        `Turn ${String(turn.turnNumber)}`
      );
    });

    this.register(GameEventNames.PassDeclared, (data) => {
      this.eventBus.emit(GameEventNames.Camera_TrackBall, {
        playerId: data.playerId,
        animationDuration: 800,
      });
    });

    this.register(GameEventNames.PassApproach, (data) => {
      this.handlePassAnimation(data, data.until);
    });
    this.register(GameEventNames.PassAttempted, (data) => {
      this.handlePassAnimation(data);
    });

    this.register(GameEventNames.PuntDeclared, (data) => {
      this.handlePuntDeclaration(data);
    });

    this.register(GameEventNames.BombThrown, (data) => {
      this.handleBombThrow(data);
    });
    this.register(GameEventNames.BombExploded, (data) => {
      this.handleBombExplosion(data);
    });

    this.unsubscribes.push(
      registerActionCommands(this.gameService, this.eventBus)
    );

    this.register(GameEventNames.PlayerStatusChanged, this.handlePlayerStatusChanged3);

    this.register(GameEventNames.BallPlaced, ({ awaitsFollowUp }) => {
      if (awaitsFollowUp) return;
      this.settleBall();
      this.scene.reconcileBallVisual();
    });

    this.register(GameEventNames.BallPickup, () => {
      this.settleBall();
      this.scene.reconcileBallVisual();
    });

    this.register(GameEventNames.PassFumbled, this.handlePassFumbled4);
  }

  private acknowledge(presentationId: string | undefined): void {
    if (presentationId)
      this.eventBus.emit(GameEventNames.UI_PresentationAcknowledged, {
        id: presentationId,
      });
  }

  private handlePassAnimation(
    data: GameEventMap[typeof GameEventNames.PassAttempted],
    until = 1
  ): void {
    const { from, finalPosition, progress = 0 } = data;
    const ball = progress === 0
      ? this.scene.ballLeaving(from, CARRIED_HEIGHT)
      : this.scene.ballSprite;
    if (!ball) {
      this.acknowledge(data.presentationId);
      return;
    }
    const release = progress === 0 ? this.throwPass(data) : 0;
    this.eventBus.emit(GameEventNames.Camera_TrackBall, { animationDuration: 1000 });
    const dx = finalPosition.x - from.x;
    const dy = finalPosition.y - from.y;
    const squares = Math.hypot(dx, dy);
    const span = until - progress;
    const apex = 1 + squares * 0.6;
    const target = this.scene.pitch.getPixelPosition(from.x + dx * until, from.y + dy * until);
    void ball.flyTo(target, {
      release,
      onLaunch: () => {
        if (progress !== 0) return;
        const long = data.passType === "Long Pass" || data.passType === "Long Bomb";
        this.eventBus.emit(GameEventNames.UI_PitchCue, long ? "longThrow" : "throw");
      },
      beforeRoll: until < 1 || (finalPosition.x === data.to.x && finalPosition.y === data.to.y),
      duration: release + Math.max(180, (500 + squares * 70) * span),
      apex: apex * span * span,
      endHeight: (1 - until) * (CARRIED_HEIGHT + 4 * apex * until),
    }).then(() => {
      if (until === 1) this.scene.pitch.clearBallLanding(true);
      this.acknowledge(data.presentationId);
    });
  }

  private throwPass(data: GameEventMap[typeof GameEventNames.PassAttempted]): number {
    const thrower = this.scene.playerSprites.get(data.playerId);
    if (thrower) {
      const target = this.scene.pitch.getPixelPosition(data.to.x, data.to.y);
      thrower.playAction("pass", target, () => {
        thrower.animateThrowGesture(facingDirection(target.x - thrower.x));
      });
    }
    this.scene.pitch.clearOtherCoachTarget();
    this.scene.pitch.markBallLanding(data.finalPosition);
    return thrower?.passRelease() ?? 0;
  }

  private handlePuntDeclaration(
    data: GameEventMap[typeof GameEventNames.PuntDeclared]
  ): void {
    const acknowledge = () => {
      this.eventBus.emit(GameEventNames.UI_PresentationAcknowledged, {
        id: data.presentationId,
      });
    };

    this.scene.playerSprites
      .get(data.playerId)
      ?.animateKickGesture(facingDirection(data.direction.x));

    if (!this.scene.ballSprite) {
      acknowledge();
      return;
    }
    const ballSprite = this.scene.ballSprite;
    const pitch = this.scene.pitch;

    const target = pitch.getPixelPosition(data.landing.x, data.landing.y);
    pitch.markBallLanding(data.landing);
    void ballSprite.flyTo(target, { duration: 900, apex: 7 }).then(() => {
      pitch.clearBallLanding(true);
      acknowledge();
    });
  }

  private handleBombThrow(data: {
    from: { x: number; y: number };
    to: { x: number; y: number };
  }): void {
    const pitch = this.scene.pitch;
    const p0 = pitch.getPixelPosition(data.from.x, data.from.y);
    const p1 = pitch.getPixelPosition(data.to.x, data.to.y);

    const bomb = this.scene.createBombSprite(p0.x, p0.y);
    pitch.markBallLanding(data.to);
    const dist = Phaser.Math.Distance.Between(p0.x, p0.y, p1.x, p1.y);
    const arc = Math.min(160, 50 + dist * 0.25);

    this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 600,
      ease: "Quad.easeInOut",
      onUpdate: (tw) => {
        const t = tw.getValue() ?? 0;
        bomb.x = Phaser.Math.Linear(p0.x, p1.x, t);
        bomb.y =
          Phaser.Math.Linear(p0.y, p1.y, t) - arc * Math.sin(Math.PI * t);
        bomb.rotation += 0.18;
      },
      onComplete: () => {
        bomb.destroy();
        pitch.clearBallLanding(true);
      },
    });
  }

  private showExplosionArea(data: { x: number; y: number }, centre: { x: number; y: number }): void {
    const pitch = this.scene.pitch;
    const area = this.scene.add.graphics();
    area.setDepth(PLAYER_DEPTH + centre.y + 50);
    area.fillStyle(0xff7722, 0.35);
    area.fillPoints(
      ([
        [data.x - 1, data.y - 1],
        [data.x + 2, data.y - 1],
        [data.x + 2, data.y + 2],
        [data.x - 1, data.y + 2],
      ] as const).map(([gx, gy]) => {
        const p = pitch.getPointPosition(gx, gy);
        return new Phaser.Math.Vector2(p.x, p.y);
      }),
      true
    );
    this.scene.tweens.add({
      targets: area,
      alpha: 0,
      duration: 550,
      ease: "Quad.easeOut",
      onComplete: () => {
        area.destroy();
      },
    });

  }

  private handleBombExplosion(data: { x: number; y: number }): void {
    const pitch = this.scene.pitch;
    const centre = pitch.getPixelPosition(data.x, data.y);
    const s = ISO.tileHeight;

    this.showExplosionArea(data, centre);

    const fireball = this.scene.add.graphics();
    fireball.setDepth(PLAYER_DEPTH + centre.y + 60);
    fireball.fillStyle(0xff4400, 0.55);
    fireball.fillCircle(0, 0, s * 1.5);
    fireball.fillStyle(0xffaa22, 0.7);
    fireball.fillCircle(0, 0, s * 0.95);
    fireball.fillStyle(0xffffdd, 0.9);
    fireball.fillCircle(0, 0, s * 0.45);
    fireball.setPosition(centre.x, centre.y);
    fireball.setScale(0.3);
    this.scene.tweens.add({
      targets: fireball,
      scale: 1.15,
      alpha: 0,
      duration: 500,
      ease: "Quad.easeOut",
      onComplete: () => {
        fireball.destroy();
      },
    });

    this.scene.cameras.main.shake(220, 0.006);
  }

  private readonly handlePlayerStatusChanged3 = (player: GameEventMap[typeof GameEventNames.PlayerStatusChanged]) => {
      const sprite = this.scene.playerSprites.get(player.id);
      const settled = sprite ? (this.actions?.afterStep(sprite) ?? sprite.motion) : Promise.resolve();
      this.scene.reconcileBallVisual();
      const reconcile = () => {
        this.scene.reconcilePlayerLocation(player.id, { kind: "status", settled });
      };
      if (sprite && this.actions && player.gridPosition)
        void settled.then(reconcile);
      else reconcile();
    };

  private readonly handlePassFumbled4 = (data: GameEventMap[typeof GameEventNames.PassFumbled]) => {
      const acknowledge = () => {
        this.acknowledge(data.presentationId);
      };
      if (!this.scene.ballSprite) {
        acknowledge();
        return;
      }
      const target = this.scene.pitch.getPixelPosition(
        data.bouncePosition.x,
        data.bouncePosition.y
      );

      const moves = this.ballMoves;
      void (this.actions?.diceLanded() ?? Promise.resolve())
        .then(() => Promise.all([this.scene.squareSettled(data.position), this.scene.ballSprite?.arrived()]))
        .then(() => {
          if (this.ballMoves !== moves) return;
          const ball = this.scene.ballLeaving(data.position, 1);
          this.scene.pitch.markBallLanding(data.bouncePosition);
          return ball?.flyTo(target, {
            duration: 380, apex: 0.9,
            onLaunch: () => { this.eventBus.emit(GameEventNames.UI_PitchCue, "bounce"); },
          });
        })
        .then(() => {
          if (this.ballMoves === moves) this.scene.pitch.clearBallLanding(true);
        })
        .then(() => new Promise((resolve) => setTimeout(resolve, 150)))
        .finally(acknowledge);
    };
}
