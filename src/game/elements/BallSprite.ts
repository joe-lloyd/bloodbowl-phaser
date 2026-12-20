import { labSettings } from "../presentation/pauseLab";
import { pitchSpeed, setPitchSpeed } from "../presentation/pitchSpeed";
import Phaser from "phaser";
import { looseBallTile } from "./targetTile";
import { ISO } from "./GridUtils";
import { PLAYER_DEPTH } from "./PlayerSprite";
import { BallTrail } from "./BallTrail";
import type { Carrier, HandOffset } from "./carrier";

export const CARRIED_HEIGHT = 1;

export class BallSprite extends Phaser.GameObjects.Container {
  private ball: Phaser.GameObjects.Container;
  private readonly groundTile: Phaser.GameObjects.Container;
  private shadow: Phaser.GameObjects.Ellipse;
  private heightM = 0;

  private flight: { tween: Phaser.Tweens.Tween; settle: () => void } | null =
    null;

  private landing: Promise<void> = Promise.resolve();

  private trail: BallTrail;

  private holder: Carrier | null = null;
  private bound: Carrier | null = null;
  private plan = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y);

    this.groundTile = looseBallTile(scene);
    this.shadow = scene.add.ellipse(0, 0, 16, 7, 0x000000, 0.45);
    this.ball = scene.add.container(0, 0);
    const leather = scene.add.ellipse(0, 0, 15, 10, 0x8b4513);
    leather.setStrokeStyle(1.5, 0x2a1408);
    const laces = scene.add.graphics();
    laces.lineStyle(1.5, 0xffffff);
    laces.lineBetween(-4, 0, 4, 0);
    laces.lineBetween(-2, -2, -2, 2);
    laces.lineBetween(1, -2, 1, 2);
    this.ball.add([leather, laces]);

    this.add([this.groundTile, this.shadow, this.ball]);
    this.setHeight(0);
    scene.add.existing(this);
    this.trail = new BallTrail(scene);
  }

  public get carrier(): Carrier | null {
    return this.holder;
  }

  public get boundTo(): Carrier | null {
    return this.bound;
  }

  public busy(): boolean {
    return this.holder !== null || this.bound !== null || this.flight !== null;
  }

  public restsAt(at: HandOffset): boolean {
    return !this.flight && !this.holder && Math.hypot(this.x - at.x, this.y - at.y) < 1;
  }

  public settled(): Promise<unknown> {
    return Promise.all([this.holder?.motion, this.bound?.motion, this.landing]);
  }

  public carry(carrier: Carrier | null): void {
    this.plan++;
    this.attach(carrier);
  }

  public carryAfter(carrier: Carrier, ready: Promise<unknown>): Promise<boolean> {
    this.bound = carrier;
    return this.when(ready, () => {
      this.attach(carrier);
    });
  }

  public dropAfter(ready: Promise<unknown>, land: () => void): Promise<boolean> {
    this.bound = null;
    return this.when(ready, land);
  }

  private when(ready: Promise<unknown>, step: () => void): Promise<boolean> {
    const plan = ++this.plan;
    return ready.then(() => {
      const due = plan === this.plan && this.active;
      if (due) step();
      return due;
    });
  }

  private restY(): number {
    return this.heightM * ISO.upPerMetre - 4;
  }

  private follow = (): void => {
    const carrier = this.holder;
    if (!carrier) return;
    if (!carrier.active) {
      this.attach(null);
      return;
    }
    const at = carrier.hand({ x: 0, y: this.restY() });
    this.setPosition(carrier.x, carrier.y);
    this.ball.setPosition(at.x, at.y);
    this.setDepth(carrier.depth + 1);
  };

  private attach(carrier: Carrier | null): void {
    this.bound = carrier;
    if (carrier === this.holder) return;
    if (this.holder) this.release();
    this.holder = carrier;
    if (!carrier) return;
    this.stopFlight();
    this.setHeight(CARRIED_HEIGHT);
    this.scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.follow);
    this.follow();
  }

  private release(): void {
    this.scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.follow);
    this.holder = null;
    const rest = this.restY();
    this.setPosition(this.x + this.ball.x, this.y + this.ball.y - rest);
    this.ball.setPosition(0, rest);
  }

  public override destroy(fromScene?: boolean): void {
    this.plan++;
    if (this.holder) this.release();
    this.trail.destroy();
    super.destroy(fromScene);
  }

  public get altitude(): number {
    return this.heightM;
  }

  public setHeight(metres: number): this {
    this.heightM = Math.max(0, metres);
    this.groundTile.setVisible(this.heightM === 0 && !this.flight);
    this.ball.y = this.restY();
    const spread = 1 / (1 + this.heightM * 0.08);
    this.shadow.setScale(spread);
    this.shadow.setAlpha(0.45 * spread);

    this.setDepth(PLAYER_DEPTH + this.y + (this.heightM > 2.5 ? 5000 : 1));
    return this;
  }

  private approachRoll(remaining: number, duration: number): void {
    if (!duration || remaining * 2 >= duration) return;
    setPitchSpeed(Math.max(0.01, Math.sqrt(2 * remaining / duration)));
  }

  private detachForFlight(delay: number): void {
    const grip = delay > 0 ? this.holder?.passGrip() : undefined;
    if (grip) this.ball.setPosition(grip.x, grip.y);
    this.attach(null);
  }

  public flyTo(
    to: { x: number; y: number },
    opts: { duration: number; apex: number; endHeight?: number; ease?: string; release?: number | undefined; beforeRoll?: boolean; onLaunch?: () => void }
  ): Promise<void> {
    this.stopFlight();
    this.plan++;
    this.bound = this.holder;
    const delay = this.holder ? (opts.release ?? 0) : 0;
    const from = { x: this.x, y: this.y, h: this.heightM };
    const end = opts.endHeight ?? 0;
    const duration = opts.duration - delay;
    const braking = opts.beforeRoll && this.scene.sys.settings.key === "SandboxScene"
      ? labSettings()?.duration ?? 0 : 0;
    this.groundTile.setVisible(false);
    const launch = () => {
      this.detachForFlight(delay);
      from.x = this.x;
      from.y = this.y;
      this.trail.startFlight(from.x, from.y + this.ball.y);
    };
    if (delay === 0) launch();
    return (this.landing = new Promise((resolve) => {
      const tween = this.scene.tweens.addCounter({
        from: 0,
        to: 1,
        delay,
        duration,
        onStart: () => {
          if (delay > 0) launch();
          opts.onLaunch?.();
        },
        ease: opts.ease ?? "Linear",
        onUpdate: (tween) => {
          const t = tween.getValue() ?? 0;
          this.x = from.x + (to.x - from.x) * t;
          this.y = from.y + (to.y - from.y) * t;
          this.approachRoll((1 - t) * duration, braking);
          this.ball.rotation += 0.25 * pitchSpeed();
          this.setHeight(
            from.h + (end - from.h) * t + 4 * opts.apex * t * (1 - t)
          );
          this.trail.addPoint(this.x, this.y + this.ball.y);
        },
        onComplete: () => {
          this.trail.endFlight();
          settle();
        },
      });
      const settle = () => {
        if (this.flight?.tween === tween) this.flight = null;
        this.groundTile.setVisible(this.heightM === 0);
        this.ball.rotation = 0;
        if (braking) requestAnimationFrame(() => {
          if (pitchSpeed() > 0) setPitchSpeed(1);
        });
        resolve();
      };
      this.flight = { tween, settle };
    }));
  }

  public arrived(): Promise<void> {
    return this.landing;
  }

  public stopFlight(): void {
    const flight = this.flight;
    if (!flight) return;
    this.flight = null;
    flight.tween.stop();
    this.trail.endFlight();
    flight.settle();
  }

  public bounce(): Promise<void> {
    return this.flyTo({ x: this.x, y: this.y }, { duration: 260, apex: 0.5 });
  }
}
