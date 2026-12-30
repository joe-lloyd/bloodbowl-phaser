import Phaser from "phaser";
import type { GameScene } from "./GameScene";
import { type AllEvents, GameEventNames } from "../types/events";
import { PLAYER_DEPTH } from "../game/elements/PlayerSprite";
import {
  BRAWL_MS,
  type CrowdSide,
  crowdSideOf,
  facingOf,
  GANG,
  squareAt,
  type ThugName,
  thugPose,
  THUGS,
  TURNS_TO_ORC_AT,
  VICTIM,
} from "../game/presentation/crowdGang";
import { DiceWatch } from "../game/presentation/diceWatch";
import { prefersReducedMotion } from "../game/presentation/motion";

const ANCHOR = { x: 192 / 384, y: 240 / 384 };
const SCALE: Record<ThugName, number> = { elf: 0.52, orc: 0.62, goblin: 0.56 };
const FACE_HEIGHT = 0.8;
const KICK_SLIDE_MS = 170;

type Pushed = AllEvents[typeof GameEventNames.PlayerPushedIntoCrowd];
type Victim = NonNullable<ReturnType<GameScene["playerSprites"]["get"]>>;

const artOf = (name: ThugName) => `crowd-gang:${name}`;

export function preloadCrowdGang(scene: Phaser.Scene): void {
  for (const name of THUGS) {
    if (scene.textures.exists(artOf(name))) continue;
    scene.load.atlas(artOf(name), `/sprites/crowd-gang/${name}.png`, `/sprites/crowd-gang/${name}.json`);
  }
}

function starburst(scene: GameScene, at: { x: number; y: number; depth: number }, size: number): void {
  const star = scene.add.star(at.x, at.y, 8, 9, 24, 0xfff1a8).setStrokeStyle(3, 0xd0021b).setDepth(at.depth);
  scene.tweens.add({
    targets: star,
    scale: { from: 0.4 * size, to: 1.5 * size },
    angle: 40,
    alpha: { from: 1, to: 0 },
    duration: 320,
    ease: "Quad.easeOut",
    onComplete: () => {
      star.destroy();
    },
  });
}

interface Drawn {
  draw: (elapsed: number) => void;
  leave: () => void;
}

function drawThug(scene: GameScene, name: ThugName, { side, into }: Brawl): Drawn[] {
  if (!scene.textures.exists(artOf(name))) return [];
  scene.textures.get(artOf(name)).setFilter(Phaser.Textures.FilterMode.LINEAR);
  const figure = scene.add.sprite(0, 0, artOf(name)).setOrigin(ANCHOR.x, ANCHOR.y).setScale(SCALE[name]);
  const thug = scene.add.container(0, 0, [scene.add.ellipse(0, 1, 40, 16, 0x000000, 0.25), figure]).setVisible(false);
  const draw = (elapsed: number) => {
    const pose = thugPose(name, elapsed, side);
    if (!pose) return;
    const at = scene.pitch.getPixelPosition(into.x + pose.offset.x, into.y + pose.offset.y);
    figure.setFrame(pose.frame);
    thug.setPosition(at.x, at.y).setAlpha(pose.alpha).setDepth(PLAYER_DEPTH + at.y).setVisible(true);
  };
  return [{ draw, leave: () => { thug.destroy(); } }];
}

interface Brawl {
  victim: Victim;
  side: CrowdSide;
  into: Pushed["into"];
}

interface Beat {
  at: number;
  land: () => void;
}

function beatsOf(scene: GameScene, { victim, side, into }: Brawl, beaten: () => void): Beat[] {
  const spot = (name: keyof typeof VICTIM) => {
    const offset = squareAt(side, VICTIM[name]);
    return scene.pitch.getPixelPosition(into.x + offset.x, into.y + offset.y);
  };
  const thud = (star: number, height: number) => {
    scene.eventBus.emit(GameEventNames.UI_PitchCue, "contact");
    const at = { x: victim.x, y: victim.y + victim.getHeadOffset() * height, depth: PLAYER_DEPTH + victim.y + 60 };
    if (star > 0) starburst(scene, at, star);
  };
  return [
    { at: GANG.elf.hits, land: () => { thud(0, 0); void victim.animateStagger(spot("shoved"), "standing"); } },
    { at: TURNS_TO_ORC_AT, land: () => { victim.setFacing(facingOf(side, { along: 1, out: 0 })); } },
    {
      at: GANG.orc.hits,
      land: () => {
        thud(1, FACE_HEIGHT);
        scene.cameraController.shake(140, 0.005);
        void victim.animateStagger(spot("punched"), "felled");
      },
    },
    {
      at: GANG.goblin.hits,
      land: () => {
        thud(0.7, 0.2);
        scene.cameraController.shake(90, 0.003);
        scene.tweens.add({ targets: victim, ...spot("kicked"), duration: KICK_SLIDE_MS, ease: "Quad.easeOut", onComplete: beaten });
      },
    },
  ];
}

function brawl(scene: GameScene, scuffle: Brawl): Promise<void> {
  const gang = THUGS.flatMap((name) => drawThug(scene, name, scuffle));
  return new Promise((resolve) => {
    const beats = beatsOf(scene, scuffle, resolve);
    scene.tweens.addCounter({
      from: 0,
      to: BRAWL_MS,
      duration: BRAWL_MS,
      onUpdate: (tween) => {
        const elapsed = tween.getValue() ?? 0;
        for (const { draw } of gang) draw(elapsed);
        while (beats[0] && beats[0].at <= elapsed) beats.shift()?.land();
      },
      onComplete: () => {
        for (const { leave } of gang) leave();
      },
    });
  });
}

async function attack(scene: GameScene, push: Pushed | undefined): Promise<void> {
  const victim = push && scene.playerSprites.get(push.playerId);
  if (!victim || prefersReducedMotion() || !victim.canStagger()) return;
  await DiceWatch.shared(scene.eventBus).landed();
  await victim.motion;
  const side = crowdSideOf(push.exitSquare, push.into);
  const { into } = push;
  const edges = [{ along: -1, out: 1 }, { along: 2, out: 1 }].map((edge) => squareAt(side, edge));
  scene.cameraController.keepInView([push.exitSquare, ...edges.map(({ x, y }) => ({ x: into.x + x, y: into.y + y }))]);
  await brawl(scene, { victim, side, into });
}

export function subscribeCrowdGang(scene: GameScene): void {
  const pushes = new Map<string, Pushed>();
  scene.subscribe(GameEventNames.PlayerPushedIntoCrowd, (push) => {
    pushes.set(push.playerId, push);
    const teamId = scene.gameService.getPlayerById(push.playerId)?.teamId;
    if (teamId !== undefined) scene.dugouts.get(teamId)?.inCrowd.add(push.playerId);
  });
  scene.subscribe(GameEventNames.PlayerStatusChanged, (player) => {
    if (!scene.dugouts.get(player.teamId)?.inCrowd.has(player.id)) return;
    const settled = DiceWatch.shared(scene.eventBus)
      .landed()
      .then(() => scene.playerSprites.get(player.id)?.motion);
    scene.reconcilePlayerLocation(player.id, { kind: "status", settled });
  });
  scene.subscribe(GameEventNames.CrowdAttacks, ({ playerId, presentationId }) => {
    const push = pushes.get(playerId);
    pushes.delete(playerId);
    void attack(scene, push).finally(() => {
      scene.eventBus.emit(GameEventNames.UI_PresentationAcknowledged, { id: presentationId });
    });
  });
}
