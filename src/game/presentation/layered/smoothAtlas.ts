import type { FrameRect, LayerData, SmoothPalette } from "../../../boundary/layeredArt";
import type { TeamColors } from "../../../types/Team";
import type { LookAtlas } from "./lookAtlas";
import { rampTint } from "./paint";

const PAGE_SIDE = 4096;
const SCALE_STEP = 8;

interface CellGrid {
  readonly margin: number;
  readonly align: number;
}

const FULL_SIZE_CELLS: CellGrid = { margin: 1, align: 1 };
const SCALED_CELLS: CellGrid = { margin: 2, align: SCALE_STEP };

export interface SmoothAtlasInput {
  readonly dodge?: LayerData;
  readonly layer: LayerData;
  readonly palette: SmoothPalette;
  readonly names: readonly string[];
  readonly size: number;
  readonly colors: TeamColors;
  readonly scale: number;
}

interface Cell {
  readonly layer: LayerData;
  readonly name: string;
  readonly rect: FrameRect;
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly h: number;
}

export interface Placed extends Cell {
  readonly page: number;
  readonly px: number;
  readonly py: number;
}

export interface CellTarget {
  readonly pixels: Uint8ClampedArray;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export interface SmoothPlan {
  readonly placed: readonly Placed[];
  readonly heights: readonly number[];
  readonly width: number;
  readonly table: Uint8ClampedArray;
  readonly scale: number;
}

function down(value: number, step: number): number {
  return Math.floor(value / step) * step;
}

function up(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

function cellOf(name: string, rect: FrameRect, frame: { size: number; grid: CellGrid; scale: number; layer: LayerData }): Cell {
  const [x, y, w, h] = rect;
  const { size, grid, scale } = frame;
  const x0 = Math.max(0, down(x - grid.margin, grid.align));
  const y0 = Math.max(0, down(y - grid.margin, grid.align));
  const x1 = Math.min(size, up(x + w + grid.margin, grid.align));
  const y1 = Math.min(size, up(y + h + grid.margin, grid.align));
  return { name, rect, layer: frame.layer, x0: x0 * scale, y0: y0 * scale, w: (x1 - x0) * scale, h: (y1 - y0) * scale };
}

function pageWidth(cells: readonly Cell[]): number {
  const widest = Math.max(1, ...cells.map((cell) => cell.w));
  const area = cells.reduce((sum, cell) => sum + cell.w * cell.h, 0);
  const square = Math.max(widest, Math.sqrt(area) * 1.1);
  return Math.min(PAGE_SIDE, up(square, 8));
}

function placeCells(cells: readonly Cell[]): { placed: Placed[]; heights: number[]; width: number } {
  const placed: Placed[] = [];
  const heights: number[] = [];
  const width = pageWidth(cells);
  let cursor = { page: 0, x: 0, y: 0, row: 0 };
  for (const cell of cells) {
    if (cell.w > PAGE_SIDE || cell.h > PAGE_SIDE) throw new Error(`Frame ${cell.name} is larger than a ${String(PAGE_SIDE)} px atlas page`);
    if (cursor.x + cell.w > width) cursor = { ...cursor, x: 0, y: cursor.y + cursor.row, row: 0 };
    if (cursor.y + cell.h > PAGE_SIDE) cursor = { page: cursor.page + 1, x: 0, y: 0, row: 0 };
    placed.push({ ...cell, page: cursor.page, px: cursor.x, py: cursor.y });
    cursor = { ...cursor, x: cursor.x + cell.w, row: Math.max(cursor.row, cell.h) };
    heights[cursor.page] = Math.max(heights[cursor.page] ?? 1, cursor.y + cursor.row);
  }
  return { placed, heights: heights.length > 0 ? heights : [1], width };
}

function hexRgb(hex: string): readonly [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function smoothColourTable(palette: SmoothPalette, colors: TeamColors): Uint8ClampedArray {
  const table = new Uint8ClampedArray((palette.colors.length + 1) * 3);
  for (const [i, hex] of palette.colors.entries()) table.set(hexRgb(hex), (i + 1) * 3);
  const kits = [
    [palette.kit1, colors.primary],
    [palette.kit2, colors.secondary],
  ] as const;
  for (const [indices, colour] of kits) {
    for (const [step, i] of indices.entries()) table.set(rampTint(colour, palette.tones[step] ?? 1), (i + 1) * 3);
  }
  return table;
}

export function paintSmoothCell(target: CellTarget, cell: Placed, plan: SmoothPlan): void {
  const [x, y, w, h, start] = cell.rect;
  const { table, scale } = plan;
  const { planes, pixels } = cell.layer;
  const left = target.x + x - cell.x0 / scale;
  const top = target.y + y - cell.y0 / scale;
  for (let row = 0; row < h; row += 1) {
    let dest = ((top + row) * target.width + left) * 4;
    let source = start + row * w;
    for (let col = 0; col < w; col += 1, dest += 4, source += 1) {
      const value = planes[source] ?? 0;
      if (value === 0) continue;
      target.pixels[dest] = table[value * 3] ?? 0;
      target.pixels[dest + 1] = table[value * 3 + 1] ?? 0;
      target.pixels[dest + 2] = table[value * 3 + 2] ?? 0;
      target.pixels[dest + 3] = planes[pixels + source] ?? 0;
    }
  }
}

export function planSmoothAtlas(input: SmoothAtlasInput): SmoothPlan {
  const { scale } = input;
  const grid = scale < 1 ? SCALED_CELLS : FULL_SIZE_CELLS;
  const cells: Cell[] = [];
  for (const name of input.names) {
    const rect = input.layer.frames[name];
    if (rect) cells.push(cellOf(name, rect, { size: input.size, grid, scale, layer: input.layer }));
  }
  if (input.dodge) {
    for (const [name, rect] of Object.entries(input.dodge.frames)) {
      cells.push(cellOf(name, rect, { size: input.size, grid, scale, layer: input.dodge }));
    }
  }
  const { placed, heights, width } = placeCells([...cells].sort((a, b) => b.h - a.h || b.w - a.w));
  return { placed, heights, width, table: smoothColourTable(input.palette, input.colors), scale };
}

export function atlasFrames(plan: SmoothPlan): LookAtlas["frames"] {
  return Object.fromEntries(plan.placed.map((cell) => [cell.name, { page: cell.page, x: cell.px, y: cell.py, w: cell.w, h: cell.h, sx: cell.x0, sy: cell.y0 }]));
}

export function buildSmoothAtlas(input: SmoothAtlasInput): LookAtlas {
  const plan = planSmoothAtlas({ ...input, scale: 1 });
  const pages = plan.heights.map((height) => ({ width: plan.width, height, pixels: new Uint8ClampedArray(plan.width * height * 4) }));
  for (const cell of plan.placed) {
    const page = pages[cell.page];
    if (page) paintSmoothCell({ pixels: page.pixels, width: page.width, x: cell.px, y: cell.py }, cell, plan);
  }
  return { size: input.size, pages, frames: atlasFrames(plan) };
}
