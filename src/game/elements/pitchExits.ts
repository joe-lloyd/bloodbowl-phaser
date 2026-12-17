import Phaser from "phaser";
import { type Player, PlayerStatus } from "../../types/Player";
import { type TeamColors } from "../../types/Team";
import { PlayerSprite, PLAYER_DEPTH } from "./PlayerSprite";
import {
  type BoardPoint,
  type BoardProjection,
  carrierProjection,
  walkingSteps,
} from "../presentation/sidelineRoutes";
import { MEDIC, facingForStep, type Facing, type MedicClip } from "../presentation/playerArt";
import { SidelineStaffSprite } from "./SidelineStaffSprite";

export type PitchExit = "walk" | "knockedOut" | "injured" | "dead";

export function pitchExitFor(player: Player): PitchExit {
  switch (player.status) {
    case PlayerStatus.KO:
      return "knockedOut";
    case PlayerStatus.INJURED:
      return "injured";
    case PlayerStatus.DEAD:
      return "dead";
    case PlayerStatus.ACTIVE:
    case PlayerStatus.PRONE:
    case PlayerStatus.REMOVED:
    case PlayerStatus.RESERVE:
    case PlayerStatus.STUNNED:
      return "walk";
  }
}

const CARRY = MEDIC.carry;
const PICKUP_MS = 1000 * MEDIC.animations.pickup / MEDIC.fps.pickup;
const MAX_LEG_MS = (7200 - PICKUP_MS) / 2;
const CARRY_SPEED = CARRY.speed * 0.65;
const PATIENT_LIFT = CARRY.track.at(-1)?.up ?? CARRY.bed;

function carrierDepth(y: number, coffinOnly: boolean): number {
  return PLAYER_DEPTH + y - (coffinOnly ? 0 : PATIENT_LIFT + 1);
}

interface Carrier {
  prop: Phaser.GameObjects.Container;
  deck: Phaser.GameObjects.Graphics;
  draw: (project: BoardProjection) => void;
}

interface PitchExitOptions {
  scene: Phaser.Scene;
  sprite: PlayerSprite;
  route: readonly BoardPoint[];
  exit: PitchExit;
  kit: TeamColors;
  signal?: AbortSignal;
}

class ExitLifetime {
  private stopped = false;
  public readonly cancelled: Promise<void>;
  public readonly cleanups: (() => void)[];
  private cleaned = false;
  private stop: () => void = () => undefined;
  private readonly options: PitchExitOptions;

  constructor(options: PitchExitOptions) {
    this.options = options;
    this.cleanups = [() => options.scene.tweens.killTweensOf(options.sprite)];
    this.cancelled = new Promise((resolve) => {
      this.stop = resolve;
    });
    options.sprite.once(Phaser.GameObjects.Events.DESTROY, this.onDestroy);
    options.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onDestroy);
    options.signal?.addEventListener("abort", this.onDestroy, { once: true });
  }

  public isStopped(): boolean {
    return this.stopped;
  }

  private clear(): void {
    if (this.cleaned) return;
    this.cleaned = true;
    for (const cleanup of this.cleanups) {
      cleanup();
    }
  }

  private onDestroy = (): void => {
    this.stopped = true;
    this.clear();
    this.stop();
  };

  public finish = (): void => {
    const { sprite, scene, signal } = this.options;
    sprite.off(Phaser.GameObjects.Events.DESTROY, this.onDestroy);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, this.onDestroy);
    signal?.removeEventListener("abort", this.onDestroy);
    this.clear();
  };
}

export function playPitchExit(options: PitchExitOptions): Promise<void> {
  const { route, signal } = options;
  const from = route[0];
  const to = route.at(-1);
  if (!from || !to || route.length < 2 || signal?.aborted)
    return Promise.resolve();
  const lifetime = new ExitLifetime(options);
  const run = runPitchExit({ options, lifetime, from, to });
  return Promise.race([run, lifetime.cancelled]).finally(lifetime.finish);
}

interface CarrierTransport {
  carrier: Carrier;
  medics: readonly [SidelineStaffSprite, SidelineStaffSprite];
  patient: PlayerSprite;
  stars: Phaser.GameObjects.Text | null;
  coffinOnly: boolean;
}

interface PatientJourney {
  options: PitchExitOptions;
  lifetime: ExitLifetime;
  from: BoardPoint;
  to: BoardPoint;
}

async function runPitchExit(journey: PatientJourney): Promise<void> {
  const { options, lifetime, to } = journey;
  const { sprite, route, exit } = options;
  if (exit === "walk") {
    await sprite.animateMovement(walkingSteps(route));
    return;
  }
  const path = carrierPath(route);
  if (path.length === 0) return;
  const transport = prepareCarrier(journey);
  await carryPlayer(journey, transport, path);
  if (lifetime.isStopped()) return;
  sprite.setPosition(to.x, to.y).setVisible(true);
}

function prepareCarrier(journey: PatientJourney): CarrierTransport {
  const { options, lifetime, from, to } = journey;
  const { scene, sprite, exit, kit } = options;
  if (exit === "injured") leaveBlood(scene, from);
  const carrier =
    exit === "dead" ? coffin(scene) : stretcher(scene, exit === "injured");
  const { prop } = carrier;
  prop.setPosition(to.x, to.y).setDepth(carrierDepth(to.y, false));
  const stars = exit === "knockedOut" ? seeingStars(scene, sprite) : null;
  const medic = (index: number) =>
    new SidelineStaffSprite({
      scene,
      x: to.x,
      y: to.y,
      role: "medic",
      kit,
      facing: "s",
      index,
    });
  const transport: CarrierTransport = {
    carrier,
    medics: [medic(0), medic(1)],
    patient: sprite,
    stars,
    coffinOnly: exit === "dead",
  };
  lifetime.cleanups.push(() => {
    destroyCarrier(transport);
  });
  return transport;
}

function destroyCarrier({
  carrier,
  medics,
  stars,
}: CarrierTransport): void {
  carrier.prop.destroy();
  for (const medic of medics) {
    medic.destroy();
  }
  if (!stars?.scene) return;
  stars.scene.tweens.killTweensOf(stars);
  stars.destroy();
}

interface CarrierLeg {
  from: BoardPoint;
  to: BoardPoint;
  start: number;
  end: number;
  project: BoardProjection;
  home: Facing;
  outbound: Facing;
}

function carrierPath(route: readonly BoardPoint[]): CarrierLeg[] {
  const legs: CarrierLeg[] = [];
  let distance = 0;
  for (const [i, to] of route.slice(1).entries()) {
    const point = route[i];
    if (!point) continue;
    const dx = to.x - point.x;
    const dy = to.y - point.y;
    const home = facingForStep(dx, dy);
    const outbound = facingForStep(-dx, -dy);
    if (!home || !outbound) continue;
    const project = carrierProjection(point, to);
    const offset = project(0, legs.length === 0 ? -(CARRY.track[0]?.across ?? 0) : 0);
    const from = { x: point.x + offset.x, y: point.y + offset.y };
    const start = distance;
    distance += Math.hypot(to.x - from.x, (to.y - from.y) * 2);
    legs.push({ from, to, start, end: distance, project, home, outbound });
  }
  return legs;
}

interface CarryPose {
  leg: CarrierLeg;
  clip: MedicClip;
  frame: number;
  fraction: number;
}

function carryPose(path: readonly CarrierLeg[], legMs: number, time: number): CarryPose {
  const first = path[0];
  const last = path.at(-1);
  if (!first || !last) throw new Error("Missing carrier route");
  const elapsed = time - legMs;
  if (elapsed >= 0 && elapsed < PICKUP_MS) {
    const frame = Math.floor(elapsed * MEDIC.fps.pickup / 1000);
    return { leg: first, clip: "pickup", frame, fraction: 0 };
  }
  const clip = elapsed < 0 ? "dash" : "run";
  const distance = last.end * (elapsed < 0 ? -elapsed : elapsed - PICKUP_MS) / legMs;
  const leg = path.find((part) => part.end >= distance) ?? last;
  const fraction = (distance - leg.start) / (leg.end - leg.start);
  const travelled = clip === "dash" ? last.end - distance : distance;
  const frame = Math.floor(travelled * MEDIC.animations[clip] / CARRY.stride) % MEDIC.animations[clip];
  return { leg, clip, frame, fraction };
}

function placeMedics(transport: CarrierTransport, pose: CarryPose): void {
  const { carrier, medics } = transport;
  const { leg, clip, frame } = pose;
  const place = (medic: SidelineStaffSprite, slot: number) => {
    const offset = leg.project(slot, 0);
    medic.setPosition(carrier.prop.x + offset.x, carrier.prop.y + offset.y);
    medic.carry(clip, clip === "dash" ? leg.outbound : leg.home, frame);
  };
  place(medics[0], CARRY.slot);
  place(medics[1], -CARRY.slot);
}

function placePatient(transport: CarrierTransport, pose: CarryPose): void {
  const { carrier, patient, coffinOnly, stars } = transport;
  const { clip, frame, leg } = pose;
  if (coffinOnly && (clip === "run" || frame >= CARRY.onBed)) {
    patient.setVisible(false);
    return;
  }
  const track = clip === "pickup" ? CARRY.track[frame] : undefined;
  const offset = leg.project(0, track?.across ?? 0);
  patient.setFacing(leg.home);
  patient.setPosition(carrier.prop.x + offset.x, carrier.prop.y + offset.y - (track?.up ?? PATIENT_LIFT));
  if (!stars) return;
  stars.setPosition(patient.x, patient.y + patient.getHeadOffset() - 4);
  stars.setDepth(PLAYER_DEPTH + patient.y + 1);
}

function carryPlayer(journey: PatientJourney, transport: CarrierTransport, path: CarrierLeg[]): Promise<void> {
  const { carrier, coffinOnly } = transport;
  const { prop, deck } = carrier;
  const legMs = Math.min(MAX_LEG_MS, 1000 * (path.at(-1)?.end ?? 0) / CARRY_SPEED);
  let current: CarrierLeg | undefined;
  const draw = (time: number) => {
    const pose = carryPose(path, legMs, time);
    const { leg, fraction } = pose;
    if (current !== leg) {
      carrier.draw(leg.project);
      current = leg;
    }
    const x = Phaser.Math.Linear(leg.from.x, leg.to.x, fraction);
    const y = Phaser.Math.Linear(leg.from.y, leg.to.y, fraction);
    prop.setPosition(x, y).setDepth(carrierDepth(y, coffinOnly));
    const drop = pose.clip === "pickup" ? CARRY.track[pose.frame]?.bed : 0;
    deck.setY(-CARRY.bed - (drop ?? 0));
    placeMedics(transport, pose);
    if (pose.clip !== "dash") placePatient(transport, pose);
  };
  draw(0);
  return new Promise((resolve) => {
    const duration = 2 * legMs + PICKUP_MS;
    const tween = journey.options.scene.tweens.addCounter({
      from: 0, to: duration, duration,
      onUpdate: (counter) => { draw(counter.getValue() ?? 0); },
      onComplete: () => { resolve(); },
    });
    journey.lifetime.cleanups.push(() => { tween.remove(); });
  });
}

function stretcher(scene: Phaser.Scene, medical: boolean): Carrier {
  const bed = scene.add.graphics();
  const shadow = scene.add.ellipse(0, 4, 66, 20, 0x000000, 0.35);
  return {
    prop: scene.add.container(0, 0, [shadow, bed]),
    deck: bed,
    draw: (project) => {
      bed.clear();

      bed.lineStyle(4, 0x5b3a1e, 1);
      for (const side of [-8, 8]) {
        const from = project(-40, side);
        const to = project(40, side);
        bed.lineBetween(from.x, from.y, to.x, to.y);
      }
      bed.fillStyle(medical ? 0xf3efe6 : 0x9a9488, 1);
      bed.fillPoints(
        [project(-34, -9), project(34, -9), project(34, 9), project(-34, 9)],
        true
      );
      if (!medical) {
        return;
      }

      bed.fillStyle(0xd0021b, 1);
      bed.fillPoints(
        [project(-9, -3), project(9, -3), project(9, 3), project(-9, 3)],
        true
      );
      bed.fillPoints(
        [project(-3, -9), project(3, -9), project(3, 9), project(-3, 9)],
        true
      );
    },
  };
}

function coffin(scene: Phaser.Scene): Carrier {
  const box = scene.add.graphics();
  const shadow = scene.add.ellipse(0, 6, 70, 22, 0x000000, 0.4);
  return {
    prop: scene.add.container(0, 0, [shadow, box]),
    deck: box,
    draw: (project) => {
      box.clear();
      const lid = (
        [
          [-38, -8],
          [-24, -13],
          [32, -13],
          [38, 0],
          [32, 13],
          [-24, 13],
        ] as const
      ).map(([x, y]) => project(x, y));
      box.fillStyle(0x4a2d16, 1);
      box.fillPoints(lid, true);
      box.lineStyle(2, 0x24150a, 1);
      box.strokePoints(lid, true);
      box.lineStyle(3, 0xd9c7a0, 1);
      const left = project(-12, 0);
      const right = project(12, 0);
      const top = project(0, -7);
      const bottom = project(0, 7);
      box.lineBetween(left.x, left.y, right.x, right.y);
      box.lineBetween(top.x, top.y, bottom.x, bottom.y);
    },
  };
}

function seeingStars(
  scene: Phaser.Scene,
  sprite: PlayerSprite
): Phaser.GameObjects.Text {
  const stars = scene.add
    .text(sprite.x, sprite.y + sprite.getHeadOffset() - 4, "★ ✦ ★", {
      fontSize: "13px",
      color: "#ffd84a",
      stroke: "#000000",
      strokeThickness: 3,
    })
    .setOrigin(0.5)
    .setDepth(sprite.depth + 1);
  scene.tweens.add({
    targets: stars,
    angle: { from: -12, to: 12 },
    duration: 300,
    yoyo: true,
    repeat: -1,
  });
  return stars;
}

function leaveBlood(scene: Phaser.Scene, at: { x: number; y: number }): void {
  const blood = scene.add.graphics().setDepth(6);
  blood.fillStyle(0x8a0b0b, 0.85);
  blood.fillEllipse(at.x, at.y, 34, 13);
  blood.fillEllipse(at.x + 16, at.y + 4, 10, 5);
  blood.fillEllipse(at.x - 15, at.y - 3, 8, 4);
  scene.tweens.add({
    targets: blood,
    alpha: 0,
    delay: 3500,
    duration: 1200,
    onComplete: () => {
      blood.destroy();
    },
  });
}
