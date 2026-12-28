import { redrawPausedPitch } from "../../presentation/renderOnChange";
import type Phaser from "phaser";
import { eachFrame, moveCameraWhilePaused } from "./cameraClock";
import type { CameraLens, CameraScene } from "./cameraPorts";
import { canvasPixelsPerScreenPixel } from "../../presentation/screenPixels";

type Camera = Phaser.Cameras.Scene2D.Camera;

function screenLens(camera: Camera, ratio: () => number): CameraLens {
  return {
    get zoom() { return camera.zoom / ratio(); },
    get scrollX() { return camera.scrollX; },
    set scrollX(value: number) { camera.scrollX = value; redrawPausedPitch(camera.scene.game); },
    get scrollY() { return camera.scrollY; },
    set scrollY(value: number) { camera.scrollY = value; redrawPausedPitch(camera.scene.game); },
    get x() { return camera.x / ratio(); },
    get y() { return camera.y / ratio(); },
    get width() { return camera.width / ratio(); },
    get height() { return camera.height / ratio(); },
    get roundPixels() { return camera.roundPixels; },
    get originX() { return camera.originX; },
    get originY() { return camera.originY; },
    get panEffect() { return camera.panEffect; },
    get zoomEffect() { return camera.zoomEffect; },
    centerOn: (x, y) => camera.centerOn(x, y),
    setBackgroundColor: (color) => camera.setBackgroundColor(color),
    setBounds: (...bounds) => camera.setBounds(...bounds),
    setZoom: (x, y) => camera.setZoom((x ?? 1) * ratio(), y === undefined ? undefined : y * ratio()),
    pan: (...move) => camera.pan(...move),
    zoomTo: (zoom, ...move) => camera.zoomTo(zoom * ratio(), ...move),
    setFollowOffset: (x, y) => {
      camera.setFollowOffset(x, y);
      redrawPausedPitch(camera.scene.game);
    },
    shake: (...shake) => camera.shake(...shake),
    startFollow: (...follow) => camera.startFollow(...follow),
    stopFollow: () => camera.stopFollow(),
    once: (event, listener) => camera.once(event, listener),
    off: (event, listener) => camera.off(event, listener),
    getBounds: () => camera.getBounds(),
  };
}

export function screenCameraScene(scene: Phaser.Scene): CameraScene {
  moveCameraWhilePaused(scene, () => {
    redrawPausedPitch(scene.game);
  });
  const ratio = () => canvasPixelsPerScreenPixel(scene.scale);
  const { scale } = scene;
  return {
    cameras: { main: screenLens(scene.cameras.main, ratio) },
    scale: {
      get width() { return scale.width / ratio(); },
      get height() { return scale.height / ratio(); },
      on: (...listen) => scale.on(...listen),
      off: (...listen) => scale.off(...listen),
    },
    input: scene.input,
    eachFrame: (step) => eachFrame(scene, step),
    time: scene.time,
    pixelRatio: ratio,
  };
}
