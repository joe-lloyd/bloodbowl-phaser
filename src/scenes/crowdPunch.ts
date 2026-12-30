import Phaser from "phaser";
import type { GameScene } from "./GameScene";
import { type AllEvents, GameEventNames } from "../types/events";
import { PLAYER_DEPTH } from "../game/elements/PlayerSprite";
import {
  CROWD_HIT_MS,
  CROWD_PUNCH_MS,
  CROWD_TURN_MS,
  type CrowdSide,
  crowdSideOf,
  orcPose,
} from "../game/presentation/crowdPunch";
import { DiceWatch } from "../game/presentation/diceWatch";
import { prefersReducedMotion } from "../game/presentation/motion";

const ORC = "crowd:orc";
const ORC_ANCHOR = { x: 192 / 384, y: 240 / 384 };
const ORC_SCALE = 0.62;
const FALLS_BACK = 0.4;
const FACE_HEIGHT = 0.8;

type Pushed = AllEvents[typeof GameEventNames.PlayerPushedIntoCrowd];
type Victim = NonNullable<ReturnType<GameScene["playerSprites"]["get"]>>;

export function preloadCrowdOrc(scene: Phaser.Scene): void {
  if (scene.textures.exists(ORC)) return;
  scene.load.atlas(ORC, "/sprites/crowd/orc.png", "/sprites/crowd/orc.json");
}

function starburst(scene: GameScene, at: { x: number; y: number }, depth: number): void {
  const star = scene.add.star(at.x, at.y, 8, 9, 24, 0xfff1a8).setStrokeStyle(3, 0xd0021b).setDepth(depth);
  scene.tweens.add({
    targets: star,
    scale: { from: 0.4, to: 1.5 },
    angle: 40,
    alpha: { from: 1, to: 0 },
    duration: 320,
    ease: "Quad.easeOut",
    onComplete: () => {
      star.destroy();
    },
  });
}

function drawOrc(scene: GameScene) {
  scene.textures.get(ORC).setFilter(Phaser.Textures.FilterMode.LINEAR);
  const figure = scene.add.sprite(0, 0, ORC).setOrigin(ORC_ANCHOR.x, ORC_ANCHOR.y).setScale(ORC_SCALE);
  const orc = scene.add.container(0, 0, [scene.add.ellipse(0, 1, 40, 16, 0x000000, 0.25), figure]);
  return { orc, figure };
}

interface Scuffle {
  victim: Victim;
  side: CrowdSide;
  into: Pushed["into"];
}

function punch(scene: GameScene, { victim, side, into }: Scuffle): Promise<void> {
  const { outward, toCrowd } = side;
  const spot = (distance: number) =>
    scene.pitch.getPixelPosition(into.x + outward.x * distance, into.y + outward.y * distance);
  const land = () => {
    scene.eventBus.emit(GameEventNames.UI_PitchCue, "contact");
    starburst(scene, { x: victim.x, y: victim.y + victim.getHeadOffset() * FACE_HEIGHT }, PLAYER_DEPTH + victim.y + 60);
    scene.cameraController.shake(140, 0.005);
    return victim.animateStagger(spot(-FALLS_BACK), "felled");
  };
  if (!scene.textures.exists(ORC)) return land();
  const { orc, figure } = drawOrc(scene);
  let hit = false;
  return new Promise((resolve) => {
    scene.tweens.addCounter({
      from: 0,
      to: CROWD_PUNCH_MS,
      duration: CROWD_PUNCH_MS,
      onUpdate: (tween) => {
        const elapsed = tween.getValue() ?? 0;
        const { frame, distance, alpha } = orcPose(elapsed, side);
        const at = spot(distance);
        figure.setFrame(frame);
        orc.setPosition(at.x, at.y).setAlpha(alpha).setDepth(PLAYER_DEPTH + at.y);
        if (elapsed >= CROWD_TURN_MS && !hit) victim.setFacing(toCrowd);
        if (elapsed < CROWD_HIT_MS || hit) return;
        hit = true;
        void land().then(resolve);
      },
      onComplete: () => {
        orc.destroy();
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
  const { x, y } = push.into;
  scene.cameraController.keepInView([push.exitSquare, { x: x + side.outward.x, y: y + side.outward.y }]);
  await punch(scene, { victim, side, into: push.into });
}

export function subscribeCrowdPunch(scene: GameScene): void {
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
