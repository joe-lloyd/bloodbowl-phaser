import type { CameraPointer, CameraScene, HeldKey } from "./cameraPorts";
import { isTyping } from "../../presentation/keyboardFocus";

interface SteeredCamera {
  zoomAt(x: number, y: number, factor: number): void;
  panBy(dx: number, dy: number): void;
}

const KEY_PAN_PX_PER_S = 900;

const ZOOM_PER_PIXEL = 0.001;

const WHEEL_STEP_MAX = 200;

const LINE_PIXELS = 16;
const KEY_CODES = { A: 65, LEFT: 37, D: 68, RIGHT: 39, W: 87, UP: 38, S: 83, DOWN: 40 };

const pressed = (keys: HeldKey[]) => (keys.some((key) => key.isDown) ? 1 : 0);

function wheelScale(mode: number | undefined, screenHeight: number): number {
  if (mode === 1) return LINE_PIXELS;
  if (mode === 2) return screenHeight;
  return 1;
}

function bindPointer(scene: CameraScene, camera: SteeredCamera): () => void {
  const { input } = scene;
  input.mouse?.disableContextMenu();

  const onWheel = (...args: [CameraPointer, unknown?, number?, number?]) => {
    const [pointer] = args;
    const dy = args[3] ?? 0;
    const mode = pointer.event instanceof WheelEvent ? pointer.event.deltaMode : undefined;
    const pixels = dy * wheelScale(mode, scene.cameras.main.height);
    const turn = Math.max(-WHEEL_STEP_MAX, Math.min(WHEEL_STEP_MAX, pixels));
    const ratio = scene.pixelRatio();
    camera.zoomAt(pointer.x / ratio, pointer.y / ratio, Math.exp(-turn * ZOOM_PER_PIXEL));
  };
  const onMove = (pointer: CameraPointer) => {
    if (!pointer.rightButtonDown() && !pointer.middleButtonDown()) return;
    const ratio = scene.pixelRatio();
    camera.panBy(
      (pointer.x - pointer.prevPosition.x) / ratio,
      (pointer.y - pointer.prevPosition.y) / ratio
    );
  };
  input.on("wheel", onWheel);
  input.on("pointermove", onMove);
  return () => {
    input.off("wheel", onWheel);
    input.off("pointermove", onMove);
  };
}

function bindPanKeys(scene: CameraScene, camera: SteeredCamera): () => void {
  const { keyboard } = scene.input;
  if (!keyboard) return () => undefined;
  const codes: number[] = [];
  const held = (...bound: number[]) => {
    codes.push(...bound);
    return bound.map((code) => keyboard.addKey(code, false));
  };
  const left = held(KEY_CODES.A, KEY_CODES.LEFT);
  const right = held(KEY_CODES.D, KEY_CODES.RIGHT);
  const up = held(KEY_CODES.W, KEY_CODES.UP);
  const down = held(KEY_CODES.S, KEY_CODES.DOWN);
  const stop = scene.eachFrame((delta) => {
    const x = pressed(right) - pressed(left);
    const y = pressed(down) - pressed(up);
    if ((!x && !y) || isTyping(document.activeElement)) return;
    const step = (KEY_PAN_PX_PER_S * delta) / 1000 / Math.hypot(x, y);

    camera.panBy(-x * step, -y * step);
  });
  return () => {
    stop();
    for (const code of codes) keyboard.removeKey(code, true);
  };
}

export function bindCameraInput(scene: CameraScene, camera: SteeredCamera): () => void {
  const releasePointer = bindPointer(scene, camera);
  const releaseKeys = bindPanKeys(scene, camera);
  return () => {
    releasePointer();
    releaseKeys();
  };
}
