import Phaser from "phaser";
import type { Team, TeamColors } from "../../types/Team";
import {
  type Facing,
  type MedicClip,
  frameName,
  hasModelArt,
  LAYERS,
  modelArt,
  preloadModels,
  textureKey,
} from "../presentation/playerArt";
import { prefersReducedMotion } from "../presentation/motion";
import { getVisibleSidelineStaff, staffModel, type CrewRole } from "../presentation/sidelineStaff";
import { PLAYER_DEPTH } from "./PlayerSprite";

const ARRIVE_MS = 250;

export function preloadSidelineArt(scene: Phaser.Scene, teams: readonly Team[]): string[] {
  const models = new Set([staffModel("medic", 0), staffModel("medic", 1)]);
  for (const team of teams) {
    for (const member of getVisibleSidelineStaff(team)) {
      models.add(staffModel(member.type, member.index, team.rosterName));
    }
  }
  const available = [...models].filter(hasModelArt);
  preloadModels(scene, available);
  return available.flatMap((model) => LAYERS.map((layer) => textureKey(model, layer)));
}

export class SidelineStaffSprite extends Phaser.GameObjects.Container {
  private layers: Phaser.GameObjects.Sprite[] = [];
  private model: string;
  private readonly role: CrewRole;
  private facing: Facing;
  private phase: number;
  private shown = "";
  private still = prefersReducedMotion();

  constructor(options: {
    scene: Phaser.Scene;
    x: number;
    y: number;
    role: CrewRole;
    roster?: string;
    kit: TeamColors;
    facing: Facing;
    index?: number;
  }) {
    const { scene, x, y, role, kit, facing, index = 0 } = options;
    super(scene, x, y);
    this.role = role;
    this.model = staffModel(role, index, options.roster);
    this.facing = facing;
    this.phase = index * (role === "cheerleader" ? 1 / 6 : 1.5);
    this.showFigure(kit);
    this.setName(`sideline:${role}:${String(index)}`);
    this.setSize(38, 60);
    scene.add.existing(this);
    if (role === "medic") return;
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.tick, this);
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.tick, this);
    });
    this.tick(0);
  }

  private showFigure(kit: TeamColors): void {
    const { scene } = this;
    const waiting = hasModelArt(this.model) && LAYERS.some((layer) => !scene.textures.exists(textureKey(this.model, layer)));
    if (!waiting) {
      this.buildFigure(kit);
      return;
    }
    const arrive = () => {
      this.buildFigure(kit);
      if (!this.still) scene.tweens.add({ targets: this, alpha: { from: 0, to: 1 }, duration: ARRIVE_MS });
    };
    scene.load.once(Phaser.Loader.Events.COMPLETE, arrive);
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      scene.load.off(Phaser.Loader.Events.COMPLETE, arrive);
    });
  }

  private buildFigure(kit: TeamColors): void {
    const { scene, facing } = this;
    if (hasModelArt(this.model)) this.add(scene.add.ellipse(0, 1, 32, 13, 0x000000, 0.25));
    const art = modelArt(this.model);
    const tints = [null, kit.primary, kit.secondary];
    for (const [i, layer] of LAYERS.entries()) {
      if (!scene.textures.exists(textureKey(this.model, layer))) continue;
      const sprite = scene.add.sprite(
        0,
        0,
        textureKey(this.model, layer),
        frameName("idle", facing, 0)
      );
      sprite.setOrigin(art.anchor[0] / art.frame, art.anchor[1] / art.frame);
      sprite.setScale(1 / (art.density ?? 1));
      if ((art.density ?? 1) > 1) sprite.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      const tint = tints[i];
      if (tint !== null && tint !== undefined) sprite.setTint(tint);
      this.layers.push(sprite);
      this.add(sprite);
    }
  }

  public carry(clip: MedicClip, facing: Facing, frame: number): void {
    this.setDepth(PLAYER_DEPTH + this.y);
    this.show(frameName(clip, facing, frame));
  }

  private pose(time: number): string {
    if (this.still) return frameName("idle", this.facing, 0);
    const seconds = time / 1000 + this.phase;
    if (this.role === "cheerleader") return this.loop("cheer", seconds);
    const art = modelArt(this.model);
    const rest = art.animations.idle / (art.fps?.idle ?? 12);
    const cycle = seconds % (rest + art.animations.cheer / (art.fps?.cheer ?? 12));
    return cycle < rest ? this.loop("idle", cycle) : this.loop("cheer", cycle - rest);
  }

  private loop(anim: "idle" | "cheer", seconds: number): string {
    const art = modelArt(this.model);
    const step = Math.floor(seconds * (art.fps?.[anim] ?? 12));
    return frameName(anim, this.facing, step % art.animations[anim]);
  }

  private tick = (time: number): void => {
    this.setDepth(PLAYER_DEPTH + this.y);
    this.show(this.pose(time));
  };

  private show(name: string): void {
    if (name === this.shown) return;
    this.shown = name;
    for (const layer of this.layers) layer.setFrame(name);
  }
}
