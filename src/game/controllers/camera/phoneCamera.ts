import type { ScreenRect } from "./CameraController";
import { ISO } from "../../elements/GridUtils";
import { bestBy } from "../../core/order";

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
const CENTRED_SHARE = 2 / 3;

interface Band {
  top: number;
  bottom: number;
}

interface Gap {
  left: number;
  right: number;
}

interface Size {
  width: number;
  height: number;
}

const room = (area: ScreenRect) =>
  Math.max(0, area.right - area.left) * Math.max(0, area.bottom - area.top);

function gapsAcross(band: Band, blocks: ScreenRect[], width: number): Gap[] {
  const edge = width - HUD_GAP_PX;
  const covering = blocks
    .filter((block) => block.top < band.bottom && block.bottom > band.top)
    .sort((a, b) => a.left - b.left);
  const gaps: Gap[] = [];
  let left = HUD_GAP_PX;
  for (const block of covering) {
    if (block.left > left) gaps.push({ left, right: Math.min(block.left, edge) });
    left = Math.max(left, block.right);
  }
  gaps.push({ left, right: edge });
  return gaps.filter((gap) => gap.right > gap.left);
}

function centredGap(gaps: Gap[], middle: number): Gap | undefined {
  const around = gaps.find((gap) => gap.left <= middle && gap.right >= middle);
  if (!around) return undefined;
  const half = Math.min(middle - around.left, around.right - middle);
  return { left: middle - half, right: middle + half };
}

function widestGap(gaps: Gap[]): Gap | undefined {
  return bestBy(gaps, (gap) => gap.right - gap.left);
}

function bandsBetween(blocks: ScreenRect[], size: Size): Band[] {
  const lowest = size.height - HUD_GAP_PX;
  const tops = [HUD_GAP_PX, ...blocks.map((block) => block.bottom)];
  const bottoms = [lowest, ...blocks.map((block) => block.top)];
  return tops.flatMap((top) =>
    bottoms
      .filter((bottom) => bottom > top && top >= HUD_GAP_PX && bottom <= lowest)
      .map((bottom) => ({ top, bottom }))
  );
}

function largestArea(
  { bands, blocks, size }: { bands: Band[]; blocks: ScreenRect[]; size: Size },
  pick: (gaps: Gap[], middle: number) => Gap | undefined
): ScreenRect | undefined {
  const areas: ScreenRect[] = [];
  for (const band of bands) {
    const gap = pick(gapsAcross(band, blocks, size.width), size.width / 2);
    if (gap) areas.push({ ...band, ...gap });
  }
  return bestBy(areas, room);
}

function clearOf(panels: ScreenRect[], size: Size): ScreenRect | undefined {
  const blocks = panels.map((panel) => ({
    left: panel.left - HUD_GAP_PX,
    top: panel.top - HUD_GAP_PX,
    right: panel.right + HUD_GAP_PX,
    bottom: panel.bottom + HUD_GAP_PX,
  }));
  const layout = { bands: bandsBetween(blocks, size), blocks, size };
  const centred = largestArea(layout, centredGap);
  const open = largestArea(layout, widestGap);
  if (!centred || !open) return centred ?? open;
  return room(centred) >= CENTRED_SHARE * room(open) ? centred : open;
}

export function phoneArea(panels: ScreenRect[], size: Size): ScreenRect {
  const clear = clearOf(panels, size);
  const roomy =
    clear !== undefined &&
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
