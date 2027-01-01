import { deviceRenderScale } from "../../../game/presentation/screenPixels";
import { useEffect, useRef, useState } from "react";
import { pageCanvas } from "../../../game/presentation/layered/atlasCanvas";
import {
  isSmoothArt,
  loadLookAtlas,
  type PortraitFacing,
} from "../../../game/presentation/layered/layeredModels";
import type { AtlasRect, LookAtlas } from "../../../game/presentation/layered/lookAtlas";
import type { PlayerAppearance } from "../../../types/Player";
import type { TeamColors } from "../../../types/Team";

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface PortraitSheet {
  readonly images: readonly HTMLCanvasElement[];
  readonly frames: readonly AtlasRect[];
  readonly box: Box;
  readonly smooth: boolean;
}

export interface SheetRequest {
  readonly model: string;
  readonly appearance: PlayerAppearance | undefined;
  readonly colors: TeamColors;
  readonly facing: PortraitFacing;
  readonly hero: boolean;
}

export interface Placement {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

function frameIndex(name: string): number {
  return Number(name.split("/", 3)[2]);
}

function firstFrameBox(frames: readonly AtlasRect[]): Box {
  const first = frames[0];
  if (!first) return { left: 0, top: 0, right: 1, bottom: 1 };
  return { left: first.sx, top: first.sy, right: first.sx + first.w, bottom: first.sy + first.h };
}

function toSheet(atlas: LookAtlas, request: SheetRequest): PortraitSheet {
  const frames = Object.entries(atlas.frames)
    .sort(([a], [b]) => frameIndex(a) - frameIndex(b))
    .map(([, rect]) => rect);
  return {
    images: atlas.pages.map((page) => pageCanvas(page)),
    frames,
    box: firstFrameBox(frames),
    smooth: isSmoothArt(request.model),
  };
}

export function loadPortraitSheet(request: SheetRequest, motion: boolean): Promise<PortraitSheet> {
  const smooth = isSmoothArt(request.model);
  const view = { kind: "portrait", facing: request.facing, motion: motion && smooth, hero: request.hero && smooth } as const;
  return loadLookAtlas({ model: request.model, appearance: request.appearance, colors: request.colors, view }).then((atlas) =>
    toSheet(atlas, request)
  );
}

const HERO_FROM_PX = 160;

export function portraitRequest(look: Pick<SheetRequest, "model" | "appearance" | "colors">, size: number): SheetRequest {
  return { ...look, facing: "se", hero: Math.round(size * deviceRenderScale()) >= HERO_FROM_PX };
}

export function sheetKey(request: SheetRequest): string {
  return JSON.stringify([request.model, request.appearance ?? {}, request.colors.primary, request.colors.secondary, request.facing, request.hero]);
}

export function drawSheetFrame(context: CanvasRenderingContext2D, sheet: PortraitSheet, draw: { index: number; at: Placement }): void {
  const rect = sheet.frames[draw.index % Math.max(sheet.frames.length, 1)];
  const image = rect ? sheet.images[rect.page] : undefined;
  if (!rect || !image) return;
  context.imageSmoothingEnabled = sheet.smooth;
  context.imageSmoothingQuality = "high";
  const { x, y, scale } = draw.at;
  context.drawImage(image, rect.x, rect.y, rect.w, rect.h, x + rect.sx * scale, y + rect.sy * scale, rect.w * scale, rect.h * scale);
}

export function useFrameClock(running: boolean, fps: number, onFrame: (tick: number) => void): void {
  const latest = useRef(onFrame);
  useEffect(() => {
    latest.current = onFrame;
  });
  useEffect(() => {
    if (!running) return;
    const start = performance.now();
    let shown = -1;
    let handle = requestAnimationFrame(function step(now) {
      const tick = Math.floor(((now - start) / 1000) * fps);
      if (tick !== shown) {
        shown = tick;
        latest.current(tick);
      }
      handle = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(handle);
    };
  }, [running, fps]);
}

export function useLatched(value: boolean): boolean {
  const [latched, setLatched] = useState(false);
  if (value && !latched) setLatched(true);
  return latched || value;
}
