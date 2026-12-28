import Phaser from "phaser";
import { pitchSpeed } from "../../presentation/pitchSpeed";
import { isDrawn, type SceneState } from "../../presentation/drawnScenes";

const STILL_PX = 0.1;

interface CameraMove {
  update(time: number, deltaMs: number): void;
}

type FrameListener = (time: number, deltaMs: number) => void;

interface FramedScene extends SceneState {
  game: { events: { on(event: string, listener: FrameListener): unknown; off(event: string, listener: FrameListener): unknown } };
}

interface MovingCameraScene extends FramedScene {
  game: FramedScene["game"] & { loop: { time: number } };
  events: { once(event: string, listener: () => void): unknown };
  cameras: { main: { scrollX: number; scrollY: number; zoom: number; panEffect: CameraMove; zoomEffect: CameraMove } };
}

interface KeyedScene {
  sys: { pause(): unknown };
  input: { keyboard?: { keys: { isDown: boolean }[] } | null };
}

export function eachFrame(scene: FramedScene, step: (deltaMs: number) => void): () => void {
  const { events } = scene.game;
  const tick: FrameListener = (_time, deltaMs) => {
    if (isDrawn(scene)) step(deltaMs);
  };
  events.on(Phaser.Core.Events.STEP, tick);
  return () => {
    events.off(Phaser.Core.Events.STEP, tick);
  };
}

export function moveCameraWhilePaused(scene: MovingCameraScene, redraw: () => void): void {
  const camera = scene.cameras.main;
  const drawn = { x: 0, y: 0, zoom: 0 };
  const stop = eachFrame(scene, (deltaMs) => {
    const heldBackMs = deltaMs * (1 - pitchSpeed());
    camera.panEffect.update(scene.game.loop.time, heldBackMs);
    camera.zoomEffect.update(scene.game.loop.time, heldBackMs);
    const { scrollX: x, scrollY: y, zoom } = camera;
    if (Math.hypot(x - drawn.x, y - drawn.y) < STILL_PX && zoom === drawn.zoom) return;
    Object.assign(drawn, { x, y, zoom });
    redraw();
  });
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
}

export function pauseWithKeysHeld({ sys, input }: KeyedScene): void {
  const held = (input.keyboard?.keys ?? []).filter((key) => key.isDown);
  sys.pause();
  for (const key of held) key.isDown = true;
}
