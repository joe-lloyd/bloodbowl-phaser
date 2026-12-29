import { ISO } from "../../elements/GridUtils";
import type { ScreenRect } from "./CameraController";

const TILES_DOWN_THE_SCREEN = 12;
const CLOSEST = 2.4;
const FURTHEST = 0.9;
const EDGE_SHARE = 0.2;

export function closeZoom(screenHeight: number): number {
  const zoom = screenHeight / (TILES_DOWN_THE_SCREEN * ISO.tileHeight);
  return Math.min(CLOSEST, Math.max(FURTHEST, zoom));
}

export function innerArea({ left, top, right, bottom }: ScreenRect): ScreenRect {
  const x = (right - left) * EDGE_SHARE;
  const y = (bottom - top) * EDGE_SHARE;
  return { left: left + x, top: top + y, right: right - x, bottom: bottom - y };
}
