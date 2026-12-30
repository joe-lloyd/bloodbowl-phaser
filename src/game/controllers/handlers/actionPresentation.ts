import type { KickoffScene } from "./scenePorts";
import { type GameEventMap, type IEventBus } from "../../../services/EventBus";
import { scopeEventBus } from "../../../services/scopedEventBus";
import { GameEventNames } from "../../../types/events";
import { dodgeDuration, type DodgeMotion } from "../../presentation/dodgeMotion";
import { prefersReducedMotion } from "../../presentation/motion";
import { DiceWatch } from "../../presentation/diceWatch";
import { FollowUpAnswer } from "../../presentation/followUpAnswer";
import { jumpStyleOf, type JumpStyle } from "../../presentation/jumpMotion";
import { CHAIN_PUSH_DELAY_MS } from "../../presentation/pushMotion";

export function facingDirection(dx: number): number {
  const direction = Math.sign(dx);
  return direction === 0 || Number.isNaN(direction) ? 1 : direction;
}

type ActionScene = Pick<
  KickoffScene,
  "playerSprites" | "tweens" | "refreshDugouts"
> & {
  pitch: Pick<KickoffScene["pitch"], "getPixelPosition" | "markBallLanding" | "clearBallLanding" | "setPathBehindPlayers"> & {
    highlightSquare(square: { x: number; y: number }, color: number): { destroy(): void };
  };
};

const HELD_PUSH_COLOR = 0xffff00;

type MovedEvent = GameEventMap[typeof GameEventNames.PlayerMoved];
type MovingSprite = KickoffScene["playerSprites"] extends ReadonlyMap<string, infer S> ? S : never;

export class ActionPresentation {
  private readonly scene: ActionScene;
  private readonly eventBus: IEventBus;
  private readonly dice: DiceWatch;
  private readonly followUp: FollowUpAnswer;
  private readonly disposeHandlers: () => void;
  private readonly barged = new Set<string>();
  private readonly spilled = new Set<string>();

  constructor(scene: ActionScene, eventBus: IEventBus) {
    this.scene = scene;
    this.eventBus = eventBus;
    this.dice = new DiceWatch(eventBus);
    const subscriptions = scopeEventBus(eventBus);
    this.followUp = new FollowUpAnswer(subscriptions);
    this.disposeHandlers = () => {
      subscriptions.dispose();
    };
    subscriptions.on(GameEventNames.PlayerMoved, (data) => {
      this.handlePlayerMove(data);
    });
    subscriptions.on(GameEventNames.PlayerStepStarted, this.onStepStarted);
    subscriptions.on(GameEventNames.PlayerStepHeld, this.onStepHeld);
    subscriptions.on(GameEventNames.PlayerThrowGesture, this.onThrowGesture);
    subscriptions.on(GameEventNames.BlockDiceKept, this.onBlockDiceKept);
    subscriptions.on(GameEventNames.PlayerPushedIntoCrowd, this.onPushedIntoCrowd);
    subscriptions.on(GameEventNames.PlayerKnockedDown, this.onKnockedDown);
    subscriptions.on(GameEventNames.PlayerStoodUp, (data) => {
      this.scene.playerSprites.get(data.playerId)?.updateStatus();
    });
  }

  dispose(): void {
    this.disposeHandlers();
    this.dice.dispose();
  }

  diceLanded(): Promise<void> {
    return this.dice.landed();
  }

  async afterStep(sprite: { motion: Promise<void> }): Promise<void> {
    await this.dice.landed();
    await sprite.motion;
  }

  private acknowledge(presentationId: string | undefined): void {
    if (presentationId)
      this.eventBus.emit(GameEventNames.UI_PresentationAcknowledged, {
        id: presentationId,
      });
  }

  private readonly onKnockedDown = ({ playerId, spill }: GameEventMap[typeof GameEventNames.PlayerKnockedDown]) => {
    const sprite = this.scene.playerSprites.get(playerId);
    if (!sprite) return;
    if (!spill) {
      void this.afterStep(sprite).then(() => { sprite.updateStatus(); });
      return;
    }
    const rolledBefore = this.dice.landed();
    sprite.motion = sprite.motion
      .then(() => rolledBefore)
      .then(() => this.spillInPlace(playerId, sprite))
      .then(() => { sprite.updateStatus(); });
  };

  private spillInPlace(playerId: string, sprite: MovingSprite): Promise<void> | undefined {
    if (this.spilled.delete(playerId) || prefersReducedMotion()) return undefined;
    return sprite.animateMovement([{ x: sprite.x, y: sprite.y }], spillMotion(sprite));
  }

  private startDodge(data: MovedEvent, sprite: MovingSprite): DodgeMotion | undefined {
    if (prefersReducedMotion()) return undefined;
    if (data.spill) {
      this.spilled.add(data.playerId);
      return spillMotion(sprite);
    }
    if (!data.dodge) return undefined;
    if (data.dodge.failed) this.spilled.add(data.playerId);
    const { markerId, failed } = data.dodge;
    const marker = this.scene.playerSprites.get(markerId);
    const from = this.scene.pitch.getPixelPosition(data.from.x, data.from.y);
    this.scene.pitch.setPathBehindPlayers(true);
    marker?.playAction("swing", from);
    return {
      marker: marker && { x: marker.x, y: marker.y },
      duration: dodgeDuration(failed, -sprite.getHeadOffset()),
      failed,
    };
  }

  private pause(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.scene.tweens.addCounter({ from: 0, to: 1, duration: ms, onComplete: () => { resolve(); } });
    });
  }

  private shove(data: Pick<MovedEvent, "from" | "pushed">, sprite: MovingSprite, played: Promise<void>): Promise<boolean> {
    const { pushed } = data;
    if (!pushed || prefersReducedMotion() || !sprite.canStagger()) return Promise.resolve(false);
    sprite.awaitShove();
    const cue = () => this.dice.landed().then(() => played);
    const blocker = pushed.blocked ? this.scene.playerSprites.get(pushed.by) : undefined;
    if (!blocker) return cue().then(() => this.pause(CHAIN_PUSH_DELAY_MS)).then(() => true);
    const target = this.scene.pitch.getPixelPosition(data.from.x, data.from.y);
    const contact = blocker.motion.then(cue).then(() => blocker.barge(target));
    blocker.motion = contact;
    this.barged.add(pushed.by);
    return contact.then(() => {
      this.barged.delete(pushed.by);
      return true;
    });
  }

  private pixelPath(data: MovedEvent, barged: boolean): { x: number; y: number }[] {
    const path = data.path ?? [];
    const first = path[0];
    const standing = first && first.x === data.from.x && first.y === data.from.y;
    const steps = barged && standing && path.length > 1 ? path.slice(1) : path;
    return steps.map((step) => this.scene.pitch.getPixelPosition(step.x, step.y));
  }

  private handlePlayerMove(
    data: GameEventMap[typeof GameEventNames.PlayerMoved]
  ): void {
    const acknowledge = () => {
      this.acknowledge(data.presentationId);
    };
    const played = this.holdPush(data);
    const sprite = this.scene.playerSprites.get(data.playerId);
    if (!sprite) {
      this.scene.refreshDugouts();
      acknowledge();
      return;
    }
    if (!data.path?.length) {
      sprite.motion = sprite.motion.finally(() => {
        this.scene.refreshDugouts();
        acknowledge();
      });
      return;
    }
    const barged = this.barged.delete(data.playerId);
    const pixelPath = this.pixelPath(data, barged);
    const shoved = this.shove(data, sprite, played);
    const moved = sprite.queueMove();
    const rolledBefore = data.pushed ? null : this.dice.landed();
    sprite.motion = sprite.motion
      .then(() => (barged ? undefined : (rolledBefore ?? this.dice.landed())))
      .then(() => played)
      .then(() => shoved)
      .then(async (stagger) => {
        if (data.pushed?.blocked) this.eventBus.emit(GameEventNames.UI_PitchCue, "contact");
        const style = data.jumped ? jumpStyleOf(sprite.getPlayer().skills) : null;
        const dodge = this.startDodge(data, sprite);
        if (data.thrown) this.scene.pitch.markBallLanding(data.to);
        await moveSprite(sprite, pixelPath, { thrown: data.thrown === true, style, dodge, stagger }).finally(moved);
        if (dodge) this.scene.pitch.setPathBehindPlayers(false);
        if (data.thrown) this.scene.pitch.clearBallLanding(true);
        this.scene.refreshDugouts();
      })
      .finally(() => {
        moved();
        acknowledge();
      });
  }

  private holdPush(data: MovedEvent): Promise<void> {
    const played = this.followUp.playsAfter(data);
    if (data.awaitsFollowUp) {
      const chosen = this.scene.pitch.highlightSquare(data.to, HELD_PUSH_COLOR);
      void played.then(() => {
        chosen.destroy();
      });
    }
    if (data.followUpData)
      this.eventBus.emit(GameEventNames.UI_FollowUpPrompt, {
        ...data.followUpData,
        repeat: true,
      });
    return played;
  }

  private readonly onStepStarted = (data: GameEventMap[typeof GameEventNames.PlayerStepStarted]) => {
    const sprite = this.scene.playerSprites.get(data.playerId);
    if (!sprite || prefersReducedMotion()) return;
    const rolledBefore = this.dice.landed();
    const moved = sprite.queueMove();
    const toward = this.scene.pitch.getPixelPosition(data.to.x, data.to.y);
    sprite.motion = sprite.motion
      .then(() => rolledBefore)
      .then(() => sprite.leanToward(toward))
      .finally(moved);
  };

  private readonly onStepHeld = ({ playerId }: GameEventMap[typeof GameEventNames.PlayerStepHeld]) => {
    const sprite = this.scene.playerSprites.get(playerId);
    if (!sprite) return;
    const rolledBefore = this.dice.landed();
    sprite.motion = sprite.motion.then(() => rolledBefore).then(() => sprite.stepBack());
  };

  private readonly onThrowGesture = (data: GameEventMap[typeof GameEventNames.PlayerThrowGesture]) => {
      const sprite = this.scene.playerSprites.get(data.playerId);
      if (!sprite) return;
      if (data.mode === "kick") {
        sprite.animateKickGesture(data.dir);
      } else {
        sprite.animateThrowGesture(data.dir);
      }
    };

  private readonly onBlockDiceKept = (data: GameEventMap[typeof GameEventNames.BlockDiceKept]) => {
      const sprites = this.scene.playerSprites;
      const defender = sprites.get(data.defenderId);
      sprites
        .get(data.attackerId)
        ?.playAction(
          "block",
          defender ? { x: defender.x, y: defender.y } : undefined
        );
    };

  private readonly onPushedIntoCrowd = (data: GameEventMap[typeof GameEventNames.PlayerPushedIntoCrowd]) => {
    const sprite = this.scene.playerSprites.get(data.playerId);
    if (!sprite) return;
    const played = this.followUp.playsAfter(data);
    if (prefersReducedMotion() || !sprite.canStagger()) {
      void played.then(() => { this.fadeOut(sprite); });
      return;
    }
    const { exitSquare: from, into, pushed } = data;
    if (!pushed) sprite.awaitShove();
    const shoved = this.shove({ from, ...(pushed && { pushed }) }, sprite, played);
    const rolledBefore = this.dice.landed();
    const moved = sprite.queueMove();
    sprite.motion = sprite.motion
      .then(() => rolledBefore)
      .then(() => shoved)
      .then(() => {
        if (pushed?.blocked) this.eventBus.emit(GameEventNames.UI_PitchCue, "contact");
        return sprite.animateStagger(this.scene.pitch.getPixelPosition(into.x, into.y), "standing");
      })
      .finally(moved);
  };

  private fadeOut(sprite: MovingSprite): void {
    this.scene.tweens.add({
      targets: sprite,
      alpha: 0,
      duration: 350,
      onComplete: () => {
        sprite.setVisible(false);
        sprite.setAlpha(1);
        this.scene.refreshDugouts();
      },
    });
  }
}

function spillMotion(sprite: MovingSprite): DodgeMotion {
  return { marker: undefined, duration: dodgeDuration(true, -sprite.getHeadOffset()), failed: true };
}

function moveSprite(
  sprite: MovingSprite,
  path: { x: number; y: number }[],
  kind: { thrown: boolean; style: JumpStyle | null; dodge: DodgeMotion | undefined; stagger: boolean }
): Promise<void> {
  const to = path.at(-1);
  if (kind.stagger && to) return sprite.animateStagger(to);
  if (kind.thrown) return sprite.animateThrow(path);
  if (kind.style) return sprite.animateJump(path, kind.style);
  return sprite.animateMovement(path, kind.dodge);
}
