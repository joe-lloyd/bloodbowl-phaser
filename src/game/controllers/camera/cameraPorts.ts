import type { Commands } from "../handlers/rendererPorts";
import type Phaser from "phaser";
import type { IEventBus } from "../../../services/EventBus";
import type { Pitch } from "../../elements/Pitch";

type Camera = Phaser.Cameras.Scene2D.Camera;

export type CameraLens = Pick<Camera,
  "zoom" | "scrollX" | "scrollY" | "x" | "y" | "width" | "height" |
  "roundPixels" | "originX" | "originY"> & Commands<Pick<Camera,
  "centerOn" | "setBackgroundColor" | "setBounds" | "setZoom" | "pan" | "zoomTo" |
  "setFollowOffset" | "shake" | "startFollow" | "stopFollow">> & {
  once(event: string, listener: () => void): unknown;
  off(event: string, listener: () => void): unknown;
  getBounds(): { x: number; y: number; right: number; bottom: number };
  panEffect: { isRunning: boolean; reset(): unknown };
  zoomEffect: { isRunning: boolean; reset(): unknown };
};

export type HeldKey = Pick<Phaser.Input.Keyboard.Key, "isDown">;

type CameraInput = Commands<Pick<Phaser.Input.InputPlugin, "on" | "off">> & {
  mouse?: Pick<Phaser.Input.Mouse.MouseManager, "disableContextMenu"> | null;
  keyboard?: { addKey(code: number, capture: boolean): HeldKey; removeKey(code: number, destroy: boolean): unknown } | null;
};

export interface CameraScene {
  cameras: { main: CameraLens };
  scale: Pick<Phaser.Scale.ScaleManager, "width" | "height"> & Commands<Pick<Phaser.Scale.ScaleManager, "on" | "off">>;
  input: CameraInput;
  eachFrame(step: (deltaMs: number) => void): () => void;
  time: {
    delayedCall(delay: number, callback: () => void): { remove(dispatchCallback?: boolean): unknown };
  };
  pixelRatio(): number;
}

export type CameraPitch = Pick<Pitch, "getPixelPosition" | "getPointPosition">;
export type CameraBus = Pick<IEventBus, "emit">;
