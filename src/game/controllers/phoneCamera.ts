import type { ScreenRect } from "./CameraController";
import { ISO } from "../elements/GridUtils";
import { bestBy } from "../core/order";

const ZOOMED_OUT_TILE_PX = 20;
const ZOOMED_IN_TILE_PX = 28;
const LEAST_CLEAR_SHARE = 0.18;

const PHONE_MIN_ZOOM = ZOOMED_OUT_TILE_PX / ISO.tileHeight;
const PHONE_MAX_ZOOM = ZOOMED_IN_TILE_PX / ISO.tileHeight;

export function phoneZoom({
  fit,
  current,
  coachZoomed,
}: {
  fit: number;
  current: number;
  coachZoomed: boolean;
}): number {
  if (coachZoomed) return current;
  const wanted = Math.min(Math.max(fit, PHONE_MIN_ZOOM), PHONE_MAX_ZOOM);
  return current < PHONE_MIN_ZOOM ? wanted : Math.min(current, wanted);
}

const HUD_GAP_PX = 24;

interface Band {
  top: number;
  bottom: number;
}

function halfWidthClear(
  band: Band,
  blocks: ScreenRect[],
  size: { width: number }
): number {
  const middle = size.width / 2;
  const gaps = blocks
    .filter((block) => block.top < band.bottom && block.bottom > band.top)
    .map((block) => {
      if (block.right <= middle) return middle - block.right;
      if (block.left >= middle) return block.left - middle;
      return 0;
    });
  return Math.min(middle - HUD_GAP_PX, ...gaps);
}

function largestMiddleArea(
  panels: ScreenRect[],
  size: { width: number; height: number }
): ScreenRect {
  const blocks = panels.map((panel) => ({
    left: panel.left - HUD_GAP_PX,
    top: panel.top - HUD_GAP_PX,
    right: panel.right + HUD_GAP_PX,
    bottom: panel.bottom + HUD_GAP_PX,
  }));
  const lowest = size.height - HUD_GAP_PX;
  const tops = [HUD_GAP_PX, ...blocks.map((block) => block.bottom)];
  const bottoms = [lowest, ...blocks.map((block) => block.top)];
  const bands = tops.flatMap((top) =>
    bottoms
      .filter((bottom) => bottom > top && top >= HUD_GAP_PX && bottom <= lowest)
      .map((bottom) => ({ top, bottom }))
  );
  const middle = size.width / 2;
  const areas = bands.map((band) => {
    const half = halfWidthClear(band, blocks, size);
    return { ...band, left: middle - half, right: middle + half };
  });
  const room = (area: ScreenRect) =>
    Math.max(0, area.right - area.left) * (area.bottom - area.top);
  return bestBy(areas, room) ?? { left: middle, top: 0, right: middle, bottom: 0 };
}

export function phoneArea(
  panels: ScreenRect[],
  size: { width: number; height: number }
): ScreenRect {
  const clear = largestMiddleArea(panels, size);
  const roomy =
    clear.right - clear.left >= size.width * LEAST_CLEAR_SHARE &&
    clear.bottom - clear.top >= size.height * LEAST_CLEAR_SHARE;
  if (roomy) return clear;
  return {
    left: size.width * 0.06,
    top: size.height * 0.24,
    right: size.width * 0.94,
    bottom: size.height * 0.86,
  };
}
