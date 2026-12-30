import { ballGrip, careerModels } from "./ballGrip";
import { dodgeImpact } from "./dodgeImpact";
import { BallTrail } from "./BallTrail";
import { LEAN, STEP_MS, leanStep, returnStep } from "./stride";
import { kickGesture, throwGesture, tumbleTo } from "./figureMotion";
import type { Carrier, HandOffset } from "./carrier";
import Phaser from "phaser";
import { type Player, PlayerCondition, hasCondition } from "../../types/Player";
import { type TeamColors } from "../../types/Team";
import {
  type Animation,
  type Facing,
  LAYERS,
  facingForStep,
  frameName,
  modelArt,
  artPositionOf,
  modelFor,
  textureKey,
} from "../presentation/playerArt";
import {
  CONTACT_MS, SWING_MS, dodgeEase, dodgeFrame, spillFacing, swingFrame, swingReach, type DodgeMotion,
} from "../presentation/dodgeMotion";
import { idlePhase, prefersReducedMotion } from "../presentation/motion";
import {
  BARGE_CONTACT_MS, BARGE_MS, KNOCK_LAND_MS, KNOCK_MS, STAGGER_MS, bargeFrame, bargeReach, knockFrame, staggerFrame, staggerProgress, type PushBody,
} from "../presentation/pushMotion";
import { jumpDuration, jumpPose, type JumpStyle } from "../presentation/jumpMotion";
import { idleFps, layeredArt, lookTextureKey } from "../presentation/layered/layeredModels";
import { showFrame, turfBody } from "../presentation/groundContact";
import { appearanceOf } from "../names/playerIdentity";
import { playerBoxOf } from "../rules/playerLocation";
import { playerRings, playerStatusMarkers } from "./playerMarkers";

export interface PlayerLook {
  rosterName: string;
  colors: TeamColors;
  facing: Facing;
}

const FPS: Record<Exclude<Animation, "idle">, number> = {
  run: 12, fall: 14, cheer: 10, block: 16, pass: 14,
};

const PASS_RELEASE_FRAME = 8;
const PASS_GRIP_MODELS = new Set([
  "bhagar_bone_giant", "bhagar_bone_giant_catcher", ...careerModels, "clan_mordkin_warp_runners", "dryad_oak", "dustgoblin_giant", "dustgoblin_scorpion", "dustgoblin_ushabti",
  "elementalair_earth", "elementalair_water", "elementalair_fire", "elementalair_incarnate",
  "elementalearth_earth", "elementalearth_water", "elementalearth_fire", "elementalearth_air", "elementalearth_incarnate",
  "elementalfire_fire", "elementalfire_earth", "elementalfire_water", "elementalfire_air", "elementalfire_incarnate",
  "elementalwater_water", "elementalwater_earth", "elementalwater_fire", "elementalwater_air", "elementalwater_incarnate",
  "engineers_ballzooka", "engineers_bombardier", "engineers_engineer", "engineers_kicker", "engineers_runner",
  "eonir_kithband", "eonir_strider", "eonir_treekin", "ethereal_banshee", "ethereal_cairn_wraith", "hung_darksoul", "hung_lineman", "hung_marauder", "hung_tong", "ind_lineman", "ind_bengal", "kalite", "basilisk", "ganasa", "isha_sister", "isha_naiad", "great_sylph", "sprite",
  "lahmian_guard", "lahmian_retainer", "lahmian_vampire", "drop_bear", "kangor", "yowie", "malal_renegade", "pogoer",
  "crester", "ignimbrite", "giant_crab", "snakeman", "snake_runner", "mesmer", "constrictor", "lybaras_bomber", "lybaras_scorpion", "lybaras_skeleton", "lybaras_stalker",
  "nippon_ashigaru", "nippon_samurai", "nippon_ninja", "warrior_monk", "ape_bonobo", "ape_chimpanzee", "ape_orangutan", "ape_silverback", "simyin_gorilla",
  "nurgled_nurgling", "nurgled_plaguebearer", "nurgled_great_unclean_one",
  "rasetra_kroq_ra", "rasetra_skeleton", "rasetra_throw_ra", "saurus_skeleton", "slann_frog_blitzer", "slann_frog_catcher", "slann_kroxigor", "slann_lineman",
  "tzeentchd_blue_horror", "tzeentchd_lord_of_change", "tzeentchd_pink_horror",
  "von_carstein_thrall", "von_carstein_vampire", "werewolf_lineman", "werewolf_raker",
]);
const ONE_SHOT: ReadonlySet<Animation> = new Set(["fall", "block", "pass"]);

const CHEER_JUMPS = 3;

const SINE_IN_OUT = "Sine.easeInOut";

export const PLAYER_DEPTH = 100;

const RAISED_DEPTH = 10_000;

export type StaggerEnd = "status" | "standing" | "felled";

export class PlayerSprite extends Phaser.GameObjects.Container implements Carrier {
  private player: Player;
  private look: PlayerLook;
  private model: string;
  private figure: Phaser.GameObjects.Container;
  private layers: Phaser.GameObjects.Sprite[] = [];
  private rings: ReturnType<typeof playerRings>;
  private markers: ReturnType<typeof playerStatusMarkers>;
  private teamTurnBorderVisible = false;

  private anim: Animation = "idle";
  private facing: Facing;

  public motion: Promise<void> = Promise.resolve();
  private queuedMoves = 0;
  private animStart = 0;
  private landAt = Infinity;
  public onLand?: () => void;

  private phase = idlePhase();
  private gripBody: string | undefined;
  private turf = "";
  private shownFrame = "";
  private heldFrame: string | null = null;

  private proneFrame: string | null = null;
  private headY = -60;

  private dugoutPose: "standing" | "lying" | null = null;

  private stillIdle = prefersReducedMotion();
  private shoved = false;
  private felled = false;
  private fadeAfterBarge: boolean | null = null;

  constructor(options: {
    scene: Phaser.Scene;
    x: number;
    y: number;
    player: Player;
    look: PlayerLook;
  }) {
    const { scene, x, y, player, look } = options;
    super(scene, x, y);
    this.player = player;
    this.look = look;
    this.facing = look.facing;
    this.model = modelFor(look.rosterName, artPositionOf(player));
    this.rings = playerRings(scene);
    const {
      shadow,
      carrierMarker,
      teamTurnBorder,
      selectionRing,
      remoteSelectionRing,
    } = this.rings;
    this.add([
      shadow,
      carrierMarker,
      teamTurnBorder,
      selectionRing,
      remoteSelectionRing,
    ]);
    this.figure = scene.add.container(0, 0);
    this.add(this.figure);
    this.buildFigure();
    this.markers = playerStatusMarkers(scene, this, this.headY);
    this.setSize(56, 80);
    this.setDepth(this.depthNow());
    this.updateStatus(false);
    this.watchAnimation(scene);
    scene.add.existing(this);
  }

  private watchAnimation(scene: Phaser.Scene): void {
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.tick, this);
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.tick, this);
    });
  }

  private buildLayeredFigure(): boolean {
    const art = layeredArt(this.model);
    const appearance = appearanceOf(this.player, this.look.rosterName);
    this.gripBody = appearance?.["body"];
    this.turf = turfBody(this.model, art, appearance);
    const key = lookTextureKey({ model: this.model, appearance, colors: this.look.colors });
    if (!art || key === null || !this.scene.textures.exists(key)) return false;
    const sprite = this.scene.add.sprite(0, 0, key, frameName("idle", this.facing, 0));
    const texels = (sprite.frame.realWidth / art.frame) * art.layered.density;
    sprite.setOrigin(art.anchor[0] / art.frame, art.anchor[1] / art.frame);
    sprite.setScale(1 / texels);
    this.layers = [sprite];
    this.figure.add(sprite);
    this.headY = sprite.frame.y / texels - art.anchor[1] / art.layered.density;
    return true;
  }

  private fps(anim: Animation): number {
    if (anim === "idle") return idleFps(this.model);
    return (FPS[anim] * modelArt(this.model).animations[anim]) / 8;
  }

  private buildFigure(): void {
    if (this.buildLayeredFigure()) return;
    const art = modelArt(this.model);
    const base = textureKey(this.model, "base");
    if (!this.scene.textures.exists(base)) {
      const token = this.scene.add.circle(0, -18, 16, this.look.colors.primary);
      token.setStrokeStyle(2, 0xffffff);
      this.figure.add(token);
      this.headY = -36;
      return;
    }
    const tints = [null, this.look.colors.primary, this.look.colors.secondary] as const;
    this.layers = LAYERS.map((layer, i) => {
      const sprite = this.scene.add.sprite(
        0,
        0,
        textureKey(this.model, layer),
        frameName("idle", this.facing, 0)
      );
      sprite.setOrigin(art.anchor[0] / art.frame, art.anchor[1] / art.frame);
      const tint = tints[i];
      if (tint !== null && tint !== undefined) sprite.setTint(tint);
      return sprite;
    });
    this.figure.add(this.layers);

    const baseLayer = this.layers[0];
    if (baseLayer) this.headY = baseLayer.frame.y - art.anchor[1];
  }

  private poseName(index: number): string {
    return this.heldFrame ?? this.proneFrame ?? frameName(this.anim, this.facing, index);
  }

  private clock = 0;
  private leanedFrom: { x: number; y: number } | null = null;

  private checkLanding(): void {
    if (this.clock < this.landAt) return;
    this.landAt = Infinity;
    if (this.visible && !this.dugoutPose) this.onLand?.();
  }

  private tick = (time: number, delta: number): void => {
    this.clock += delta;
    this.checkLanding();
    if (this.layers.length === 0 || !this.visible) return;
    const count = modelArt(this.model).animations[this.anim];
    const once = ONE_SHOT.has(this.anim);
    const step = Math.floor(
      (((this.anim === "idle" ? time : this.clock - this.animStart) + (once ? 0 : this.phase)) / 1000) *
        this.fps(this.anim)
    );
    let index = step % count;
    if (once) index = Math.min(step, count - 1);
    else if (this.anim === "idle" && this.stillIdle) index = 0;
    const name = this.poseName(index);
    if (name !== this.shownFrame) {
      this.shownFrame = name;
      showFrame(this.layers, this.turf, name);
    }
    this.setDepth(this.depthNow());
  };

  private raised = false;
  private flying = false;
  private throwTrail: BallTrail | undefined;

  private setFlying(flying: boolean): void {
    this.flying = flying;
    this.setDepth(this.depthNow());
  }

  public setRaised(raised: boolean): void {
    this.raised = raised;
    this.setDepth(this.depthNow());
  }

  private depthNow(): number {
    return PLAYER_DEPTH + this.y + (this.raised || this.flying ? RAISED_DEPTH : 0);
  }

  private play(anim: Animation, fromStart = true): void {
    if (this.leanedFrom) this.heldFrame = null;
    this.leanedFrom = null;
    if (this.anim === anim && !fromStart) return;
    this.proneFrame = null;
    this.anim = anim;
    this.animStart = this.clock;
    this.landAt = anim === "fall" && fromStart ? this.clock + KNOCK_LAND_MS : Infinity;
    if (anim === "fall" && !fromStart) {
      this.animStart -= 10_000;
    }
  }

  public setDugoutPose(pose: "standing" | "lying", animate = false): void {
    this.dugoutPose = pose;
    this.updateStatus(animate);
  }

  public queueMove(): () => void {
    this.queuedMoves++;
    let queued = true;
    return () => {
      if (!queued) return;
      queued = false;
      this.queuedMoves--;
    };
  }

  public isMoving(): boolean {
    return this.queuedMoves > 0;
  }

  public setFacing(facing: Facing): void {
    this.facing = facing;
  }

  public takeOff(): Facing | undefined {
    const lying = this.anim === "fall" ? this.facing : undefined;
    this.shoved = false;
    this.felled = false;
    this.setVisible(false);
    return lying;
  }

  private awaitsStretcher(): boolean {
    return this.felled && playerBoxOf(this.player) !== "pitch";
  }

  public override setVisible(visible: boolean): this {
    return super.setVisible(visible || this.shoved || this.awaitsStretcher());
  }

  public getFacing(): Facing {
    return this.facing;
  }

  private hasAnimation(anim: Animation): boolean {
    const layer = this.layers[0];
    return !!layer && layer.texture.has(frameName(anim, this.facing, 0));
  }

  private dodgeBody() {
    const smooth = this.layers[0]?.texture.has(frameName("dodge", this.facing, 0)) ?? false;
    return { art: modelArt(this.model), facing: this.facing, smooth };
  }

  private swing(target: { x: number; y: number }): void {
    this.play("block");
    const body = this.dodgeBody();
    const dx = target.x - this.x;
    const dy = target.y - this.y;
    const reach = Math.min(0.72, Math.max(0.2, 1 + this.headY * 0.72 / Math.hypot(dx, 2 * dy)));
    this.scene.tweens.addCounter({
      from: 0,
      to: SWING_MS,
      duration: SWING_MS,
      onUpdate: (tween) => {
        if (this.anim !== "block") return;
        const elapsed = tween.getValue() ?? 0;
        const lunge = swingReach(elapsed) * reach;
        this.figure.setPosition(dx * lunge, dy * lunge);
        this.heldFrame = swingFrame(body, elapsed);
      },
      onComplete: () => {
        this.figure.setPosition(0, 0);
        this.heldFrame = null;
        if (this.anim === "block") this.play("idle");
      },
    });
  }

  public playAction(
    anim: "block" | "pass" | "swing",
    target?: { x: number; y: number },
    fallback?: () => void
  ): void {
    if (this.isDown() || this.dugoutPose) return;
    if (target) {
      const facing = facingForStep(target.x - this.x, target.y - this.y);
      if (facing) this.facing = facing;
    }
    if (anim === "swing") {
      if (target && this.hasAnimation("block")) this.swing(target);
      return;
    }
    if (!this.hasAnimation(anim)) {
      fallback?.();
      return;
    }
    this.play(anim);
    const frames = modelArt(this.model).animations[anim];
    this.scene.time.delayedCall((frames / this.fps(anim)) * 1000 + 150, () => {
      if (this.anim === anim && !this.isDown()) this.play("idle");
    });
  }

  private isDown(): boolean {
    return this.player.status === "Prone" || this.player.status === "Stunned";
  }

  public updateStatus(animate = true): void {
    if (this.dugoutPose) {
      this.showDugoutPose(this.dugoutPose, animate);
      return;
    }
    if (this.shoved || this.awaitsStretcher()) return;

    this.felled = false;
    this.setVisible(playerBoxOf(this.player) === "pitch");
    if (this.isDown()) {
      if (this.anim !== "fall") this.play("fall", animate);
    } else if (this.anim === "fall") {
      this.play("idle");
    }
    this.figure.setAlpha(1);
    this.markers.stunnedMarker.setVisible(this.player.status === "Stunned");
    this.refreshTeamTurnBorder();
    this.refreshDistractedMarker();
    this.refreshFrog();
  }

  private showDugoutPose(pose: "standing" | "lying", animate: boolean): void {
    this.setVisible(true);
    this.figure.setAlpha(1);
    this.play(pose === "lying" ? "fall" : "idle", animate);
    this.markers.stunnedMarker.setVisible(false);
    this.rings.teamTurnBorder.setVisible(false);
    this.markers.distractedMarker.setVisible(false);
    this.markers.frogMarker.setVisible(false);
    this.figure.setScale(1);
  }

  private refreshFrog(): void {
    const frog = hasCondition(this.player, PlayerCondition.FROG);
    this.markers.frogMarker.setVisible(frog);
    this.figure.setScale(frog ? 0.55 : 1);
  }

  private refreshDistractedMarker(): void {
    this.markers.distractedMarker.setVisible(
      hasCondition(this.player, PlayerCondition.DISTRACTED)
    );
  }

  public resetOrientation(): void {
    this.figure.setAngle(0);
    this.facing = this.look.facing;
    if (!this.isDown()) this.play("idle");
    this.refreshTeamTurnBorder();
  }

  public setTeamTurnBorder(visible: boolean): void {
    this.teamTurnBorderVisible = visible;
    this.refreshTeamTurnBorder();
  }

  private refreshTeamTurnBorder(): void {
    if (this.shoved) return;
    if (this.player.status === "Stunned") {
      this.rings.teamTurnBorder.setStrokeStyle(3, 0xffa500, 0.9);
    } else if (this.player.status === "Prone") {
      this.rings.teamTurnBorder.setStrokeStyle(3, 0xffff00, 0.9);
    } else {
      this.rings.teamTurnBorder.setStrokeStyle(2, 0xffffff, 0.4);
    }

    this.rings.teamTurnBorder.setVisible(
      this.teamTurnBorderVisible || this.isDown()
    );
  }

  public setActivated(activated: boolean): void {
    if (!activated) this.updateStatus();
    if (this.fadeAfterBarge === null) {
      if (activated) this.figure.setAlpha(0.55);
    } else this.fadeAfterBarge = activated;
  }

  public hand(rest: HandOffset): HandOffset {
    return this.gripAt(this.shownFrame) ?? { x: rest.x + this.figure.x, y: rest.y + this.figure.y };
  }

  public passGrip(): HandOffset | undefined {
    if (!PASS_GRIP_MODELS.has(this.model)) return;
    return this.gripAt(frameName("pass", this.facing, PASS_RELEASE_FRAME));
  }

  private gripAt(frame: string): HandOffset | undefined {
    const grip = ballGrip(this.model, frame, this.gripBody);
    const { x, y, rotation, scaleX, scaleY } = this.figure;
    if (!grip) return;
    const gx = grip.x * scaleX;
    const gy = grip.y * scaleY;
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    return { x: gx * cos - gy * sin + x, y: gx * sin + gy * cos + y };
  }

  public passRelease(): number | undefined {
    const frame = PASS_RELEASE_FRAME;
    if (!this.gripAt(frameName("pass", this.facing, frame))) return;
    return (1000 * frame) / this.fps("pass");
  }

  public setCarryingBall(carrying: boolean): void {
    this.rings.carrierMarker.setVisible(carrying);
    this.markers.carrierBadge.setVisible(carrying);
  }

  public highlight(color: number): void {
    this.rings.selectionRing.setStrokeStyle(4, color);
    this.rings.selectionRing.setVisible(true);
  }

  public unhighlight(): void {
    this.rings.selectionRing.setVisible(false);
  }

  public setRemoteSelected(active: boolean): void {
    this.rings.remoteSelectionRing.setVisible(active);
  }

  public getPlayer(): Player {
    return this.player;
  }

  public getHeadOffset(): number {
    return this.headY;
  }

  private async dodge(to: { x: number; y: number }, motion: DodgeMotion): Promise<void> {
    const from = { x: this.x, y: this.y };
    this.facing = facingForStep(to.x - from.x, to.y - from.y) ?? this.facing;
    this.play("run");
    const body = this.dodgeBody();
    const landing = { ...body, facing: spillFacing(motion.marker ?? from, to, body) };
    const progress = dodgeEase(motion);
    dodgeImpact(this, this.headY, motion);
    this.heldFrame = dodgeFrame(body, motion, 0);
    const scale = this.figure.scaleX;
    const lean = to.x >= from.x ? 1 : -1;
    return new Promise((resolve) => {
      this.scene.tweens.addCounter({
        from: 0,
        to: motion.duration,
        duration: motion.duration,
        onUpdate: (tween) => {
          const elapsed = tween.getValue() ?? 0;
          const t = progress(elapsed / motion.duration);
          this.setPosition(Phaser.Math.Linear(from.x, to.x, t), Phaser.Math.Linear(from.y, to.y, t));
          const falling = motion.failed && elapsed > CONTACT_MS + 20;
          this.heldFrame = dodgeFrame(falling ? landing : body, motion, elapsed);
          const dip = body.smooth || falling ? 0 : swingReach(Math.min(elapsed, SWING_MS));
          this.figure.setAngle(lean * 22 * dip).setScale(scale, scale * (1 - 0.27 * dip));
        },
        onComplete: () => {
          this.heldFrame = null;
          this.figure.setAngle(0).setScale(scale);
          if (motion.failed) {
            this.play("fall", false);
            this.proneFrame = dodgeFrame(landing, motion, motion.duration);
            this.onLand?.();
          } else this.play("idle");
          resolve();
        },
      });
    });
  }

  public async animateMovement(
    path: { x: number; y: number }[],
    dodge?: DodgeMotion
  ): Promise<void> {
    const first = path[0];
    if (dodge && first) {
      await this.dodge(first, dodge);
      return this.animateMovement(path.slice(1));
    }
    if (path.length === 0) return;
    return new Promise((resolve) => {
      let from = { x: this.x, y: this.y };
      const tweens = path.map((step, index) => {
        const start = from;
        from = step;
        return {
          x: step.x,
          y: step.y,
          duration: STEP_MS * (index === 0 && this.leanedFrom ? 1 - LEAN : 1),
          ease: "Linear",
          onStart: () => {
            const facing = facingForStep(step.x - start.x, step.y - start.y);
            if (facing) this.facing = facing;
          },
        };
      });
      this.play("run", false);
      this.scene.tweens.chain({
        targets: this,
        tweens,
        onComplete: () => {
          if (!this.isDown() && this.queuedMoves <= 1) this.play("idle");
          resolve();
        },
      });
    });
  }

  public async leanToward(to: { x: number; y: number }): Promise<void> {
    if (this.leanedFrom) return;
    const from = { x: this.x, y: this.y };
    this.facing = facingForStep(to.x - from.x, to.y - from.y) ?? this.facing;
    this.play("run", false);
    await leanStep(this.scene, this, to);
    this.leanedFrom = from;
    this.heldFrame = this.shownFrame;
  }

  public async stepBack(): Promise<void> {
    const home = this.leanedFrom;
    if (!home) return;
    this.play("idle");
    await returnStep(this.scene, this, home);
  }

  private pushBody(clip: "barge" | "stagger"): PushBody {
    const posed = this.layers[0]?.texture.has(frameName(clip, this.facing, 0)) ?? false;
    return { art: modelArt(this.model), facing: this.facing, posed };
  }

  public canStagger(): boolean {
    return this.pushBody("stagger").posed || this.hasAnimation("fall");
  }

  public awaitShove(): void {
    this.shoved = true;
  }

  private landShove(): void {
    this.shoved = false;
    this.heldFrame = null;
    this.felled = this.visible && playerBoxOf(this.player) !== "pitch";
    if (this.felled) this.play("fall", false);
    else this.updateStatus();
  }

  public barge(target: { x: number; y: number }): Promise<void> {
    const home = { x: this.x, y: this.y };
    const reach = { x: target.x - home.x, y: target.y - home.y };
    this.facing = facingForStep(reach.x, reach.y) ?? this.facing;
    const body = this.pushBody("barge");
    const length = reach.x * reach.x + reach.y * reach.y;
    const able = body.posed || this.hasAnimation("block");
    if (this.isDown() || this.dugoutPose || length === 0 || !able) return Promise.resolve();
    this.play("idle");
    this.fadeAfterBarge = this.figure.alpha < 1;
    this.figure.setAlpha(1);
    return new Promise((resolve) => {
      this.scene.tweens.addCounter({
        from: 0,
        to: BARGE_MS,
        duration: BARGE_MS,
        onUpdate: (tween) => {
          const elapsed = tween.getValue() ?? 0;
          const carried = ((this.x - home.x) * reach.x + (this.y - home.y) * reach.y) / length;
          const lunge = bargeReach(elapsed) - carried;
          const following = carried > 0;
          const offset = following ? Math.max(0, lunge) : lunge;
          this.figure.setPosition(reach.x * offset, reach.y * offset);
          this.heldFrame = following && offset === 0 ? null : bargeFrame(body, elapsed);
          if (elapsed < BARGE_CONTACT_MS) return;
          resolve();
        },
        onComplete: () => {
          this.figure.setPosition(0, 0);
          this.heldFrame = null;
          if (this.fadeAfterBarge) this.figure.setAlpha(0.55);
          this.fadeAfterBarge = null;
          resolve();
        },
      });
    });
  }

  private fallsFromShove(end: StaggerEnd): boolean {
    if (end !== "status") return end === "felled";
    return this.isDown() || playerBoxOf(this.player) !== "pitch";
  }

  public animateStagger(to: { x: number; y: number }, end: StaggerEnd = "status"): Promise<void> {
    const from = { x: this.x, y: this.y };
    const lying = this.anim === "fall";
    const felled = !lying && this.fallsFromShove(end);
    if (!lying) {
      this.facing = facingForStep(from.x - to.x, from.y - to.y) ?? this.facing;
      this.play("idle");
    }
    const body = this.pushBody("stagger");
    const frames = body.art.animations.fall;
    const duration = felled ? KNOCK_MS : STAGGER_MS;
    let landed = false;
    return new Promise((resolve) => {
      this.scene.tweens.addCounter({
        from: 0,
        to: duration,
        duration,
        onUpdate: (tween) => {
          const elapsed = tween.getValue() ?? 0;
          if (felled && !landed && elapsed >= KNOCK_LAND_MS) {
            landed = true;
            this.onLand?.();
          }
          const t = staggerProgress(elapsed / STAGGER_MS);
          this.setPosition(Phaser.Math.Linear(from.x, to.x, t), Phaser.Math.Linear(from.y, to.y, t));
          if (felled) this.heldFrame = knockFrame(body.facing, elapsed, frames);
          else if (!lying) this.heldFrame = staggerFrame(body, elapsed);
        },
        onComplete: () => {
          this.setPosition(to.x, to.y);
          if (felled) this.play("fall", false);
          if (end === "standing") this.heldFrame = null;
          else this.landShove();
          resolve();
        },
      });
    });
  }

  public async animateJump(
    path: { x: number; y: number }[],
    style: JumpStyle
  ): Promise<void> {
    const dest = path.at(-1);
    if (!dest) return;
    if (prefersReducedMotion()) return this.animateMovement(path);
    const from = { x: this.x, y: this.y };
    const facing = facingForStep(dest.x - from.x, dest.y - from.y);
    if (facing) this.facing = facing;
    const lean = dest.x >= from.x ? 1 : -1;
    const scale = this.figure.scaleX;
    const runFrames = modelArt(this.model).animations.run;
    const air = this.hasAnimation("run") ? frameName("run", this.facing, Math.min(3, runFrames - 1)) : null;
    this.setFlying(true);
    this.play("idle");
    return new Promise((resolve) => {
      this.scene.tweens.addCounter({
        from: 0,
        to: jumpDuration(style),
        duration: jumpDuration(style),
        onUpdate: (tween) => {
          const pose = jumpPose(style, tween.getValue() ?? 0);
          this.setPosition(
            Phaser.Math.Linear(from.x, dest.x, pose.progress),
            Phaser.Math.Linear(from.y, dest.y, pose.progress)
          );
          this.figure
            .setPosition(0, -pose.lift)
            .setAngle(lean * pose.tilt)
            .setScale(scale * (1 + 0.09 * pose.squash), scale * (1 - 0.13 * pose.squash));
          this.heldFrame = pose.airborne ? air : null;
        },
        onComplete: () => {
          this.heldFrame = null;
          this.figure.setPosition(0, 0).setAngle(0).setScale(scale);
          this.setFlying(false);
          resolve();
        },
      });
    });
  }

  public async animateThrow(path: { x: number; y: number }[]): Promise<void> {
    const dest = path.at(-1);
    if (!dest) return;
    const trail = (this.throwTrail ??= new BallTrail(this.scene));
    this.setFlying(true);
    await tumbleTo({ mover: this, figure: this.figure, trail, centre: this.headY / 2 }, dest);
    this.setFlying(false);
  }

  public override destroy(fromScene?: boolean): void {
    this.throwTrail?.destroy();
    super.destroy(fromScene);
  }

  public animateThrowGesture(dir = 1): void {
    throwGesture(this.figure, dir);
  }

  public animateKickGesture(dir = 1): void {
    kickGesture(this.figure, dir);
  }

  public signalSpeech() {
    const cue = this.scene.add.graphics().setPosition(0, this.headY - 52);
    cue.fillStyle(0x102236).fillRoundedRect(-25, -16, 50, 30, 11);
    cue.lineStyle(3, 0xffd081).strokeRoundedRect(-25, -16, 50, 30, 11);
    cue.fillStyle(0xffd081).fillTriangle(-8, 13, 8, 13, 0, 23);
    for (const x of [-12, 0, 12]) cue.fillCircle(x, -1, 3.5);
    this.add(cue);
    if (!prefersReducedMotion() && this.anim === "idle" && this.layers.length > 0) {
      this.scene.tweens.add({
        targets: this.layers, y: -13, duration: 155, ease: SINE_IN_OUT, yoyo: true, repeat: 1,
      });
    }
    return () => { cue.destroy(); };
  }

  public async playCelebrateAnimation(): Promise<void> {
    const standing = () => !this.isDown() && this.dugoutPose !== "lying";
    if (!standing()) return;
    await this.motion;
    if (!standing()) return;
    const frames = modelArt(this.model).animations.cheer;
    return new Promise((resolve) => {
      this.scene.time.delayedCall(Math.random() * 400, () => {
        if (!standing()) {
          resolve();
          return;
        }
        this.play("cheer");
        const ms = ((CHEER_JUMPS * frames) / this.fps("cheer")) * 1000;
        this.scene.time.delayedCall(ms, () => {
          if (this.anim === "cheer") this.play("idle");
          resolve();
        });
      });
    });
  }
}
