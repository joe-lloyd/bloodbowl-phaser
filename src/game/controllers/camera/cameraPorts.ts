import type { IEventBus } from "../../../services/EventBus";

export interface CameraLens {
  zoom: number;
  scrollX: number;
  scrollY: number;
  x: number;
  y: number;
  width: number;
  height: number;
  roundPixels: boolean;
  originX: number;
  originY: number;
  centerOn(x: number, y: number): unknown;
  setBackgroundColor(color: string | number): unknown;
  setBounds(x: number, y: number, width: number, height: number): unknown;
  setZoom(zoom: number): unknown;
  pan(x: number, y: number, duration?: number, ease?: string, force?: boolean): unknown;
  zoomTo(zoom: number, duration?: number, ease?: string, force?: boolean): unknown;
  setFollowOffset(x: number, y: number): unknown;
  shake(duration: number, intensity: number): unknown;
  startFollow(target: object, roundPixels?: boolean, lerpX?: number, lerpY?: number): unknown;
  stopFollow(): unknown;
  once(event: string, listener: () => void): unknown;
  off(event: string, listener: () => void): unknown;
  getBounds(): { x: number; y: number; right: number; bottom: number };
  panEffect: { isRunning: boolean; reset(): unknown };
  zoomEffect: { isRunning: boolean; reset(): unknown };
}

export interface HeldKey { isDown: boolean }

export interface CameraPointer {
  x: number;
  y: number;
  prevPosition: { x: number; y: number };
  event?: Event;
  rightButtonDown(): boolean;
  middleButtonDown(): boolean;
}

export interface CameraInput {
  on(event: string, listener: (...args: [CameraPointer, unknown?, number?, number?]) => void): unknown;
  off(event: string, listener: (...args: [CameraPointer, unknown?, number?, number?]) => void): unknown;
  mouse?: { disableContextMenu(): unknown } | null;
  keyboard?: {
    addKey(code: number, capture: boolean): HeldKey;
    removeKey(code: number, destroy: boolean): unknown;
  } | null;
}

export interface CameraScene {
  cameras: { main: CameraLens };
  scale: {
    width: number;
    height: number;
    on(event: string, listener: () => void, context?: unknown): unknown;
    off(event: string, listener: () => void, context?: unknown): unknown;
  };
  input: CameraInput;
  eachFrame(step: (deltaMs: number) => void): () => void;
  time: {
    delayedCall(delay: number, callback: () => void): { remove(dispatchCallback?: boolean): unknown };
  };
  pixelRatio(): number;
}

export interface CameraPitch {
  getPixelPosition(x: number, y: number): { x: number; y: number };
  getPointPosition(x: number, y: number): { x: number; y: number };
}

export type CameraBus = Pick<IEventBus, "emit">;
