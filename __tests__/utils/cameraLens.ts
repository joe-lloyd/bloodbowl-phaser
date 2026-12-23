import type { CameraLens } from "../../src/game/controllers/cameraPorts";

export const nothing = () => undefined;
export const SCREEN = { width: 1000, height: 800 };

export class Lens implements CameraLens {
  zoom = 1;
  x = 0;
  y = 0;
  width = SCREEN.width;
  height = SCREEN.height;
  roundPixels = false;
  originX = 0.5;
  originY = 0.5;
  readonly centre = { x: 500, y: 400 };
  readonly offset = { x: 0, y: 0 };
  aimedAt = { x: 0, y: 0 };
  pans = 0;
  gliding = false;
  panEffect = {
    isRunning: false,
    reset: () => {
      this.panEffect.isRunning = false;
    },
  };
  zoomEffect = { isRunning: false, reset: nothing };
  setBackgroundColor = nothing;
  setBounds = nothing;
  shake = nothing;
  startFollow = nothing;
  stopFollow = nothing;
  once = nothing;
  off = nothing;

  get scrollX() {
    return this.centre.x - this.width / 2;
  }

  set scrollX(value: number) {
    this.centre.x = value + this.width / 2;
  }

  get scrollY() {
    return this.centre.y - this.height / 2;
  }

  set scrollY(value: number) {
    this.centre.y = value + this.height / 2;
  }

  centerOn(x: number, y: number) {
    Object.assign(this.centre, { x, y });
  }

  pan(x: number, y: number) {
    this.pans++;
    this.panEffect.isRunning = this.gliding;
    if (!this.gliding) this.centerOn(x, y);
    this.aimedAt = { x, y };
  }

  setZoom(zoom = 1) {
    this.zoom = zoom;
  }

  zoomTo(zoom: number) {
    this.zoom = zoom;
  }

  setFollowOffset(x = 0, y = 0) {
    Object.assign(this.offset, { x, y });
  }

  getBounds() {
    return { x: 0, y: 0, right: 5000, bottom: 5000 };
  }
}
