import type { LayerData, SmoothPalette } from "../../../boundary/layeredArt";
import type { TeamColors } from "../../../types/Team";
import type { AtlasRect } from "./lookAtlas";
import { atlasFrames, planSmoothAtlas, type Placed } from "./smoothAtlas";

const CHANNELS = 4;
const OPAQUE = 255;

export interface MatchPage {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array<ArrayBuffer>;
}

export interface MatchAtlas {
  readonly size: number;
  readonly pages: readonly MatchPage[];
  readonly frames: Readonly<Record<string, AtlasRect>>;
}

export interface MatchAtlasInput {
  readonly layer: LayerData;
  readonly palette: SmoothPalette;
  readonly dodge?: LayerData;
  readonly size: number;
  readonly colors: TeamColors;
  readonly scale: number;
}

interface Spread {
  readonly first: Int32Array;
  readonly near: Uint8Array;
  readonly far: Uint8Array;
}

const EIGHTHS = 8;
const EVENS = 0xff00ff;
const WHOLE_PIXEL_SHIFT = 6;
const HALF_PIXEL = 0x200020;

function spreadOver(size: number, scale: number): Spread {
  const width = scale * EIGHTHS;
  const first = new Int32Array(size);
  const near = new Uint8Array(size);
  const far = new Uint8Array(size);
  for (let at = 0; at < size; at += 1) {
    const start = at * width;
    first[at] = Math.floor(start / EIGHTHS);
    near[at] = Math.min(width, EIGHTHS - (start % EIGHTHS));
    far[at] = width - (near[at] ?? 0);
  }
  return { first, near, far };
}

function wordsOf(bytes: Uint8Array<ArrayBuffer>): Uint32Array {
  return new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / CHANNELS);
}

interface Brush {
  readonly spread: Spread;
  readonly inks: Uint32Array;
  readonly full: Uint32Array;
  readonly line: Int32Array;
  readonly sums: Int32Array;
}

function inkTable(table: Uint8ClampedArray): Uint32Array {
  const count = table.length / 3;
  const bytes = new Uint8Array(count * CHANNELS);
  for (let value = 0; value < count; value += 1) {
    bytes.set(table.subarray(value * 3, value * 3 + 3), value * CHANNELS);
    bytes[value * CHANNELS + 3] = OPAQUE;
  }
  return wordsOf(bytes);
}

function softened(ink: number, alpha: number): number {
  const evens = (ink & EVENS) * alpha + 0x800080;
  const odd = ((ink >>> 8) & 0xff) * alpha + 0x80;
  const pair = ((evens + ((evens >>> 8) & EVENS)) >>> 8) & EVENS;
  return (pair | (((odd + (odd >>> 8)) >>> 8) << 8) | (alpha << 24)) >>> 0;
}

interface Sheet {
  readonly words: Uint32Array;
  readonly width: number;
  readonly corner: number;
}

function inkCell({ words, width, corner }: Sheet, inks: Uint32Array, cell: Placed): void {
  const { planes, pixels } = cell.layer;
  const { 2: w, 3: h, 4: start } = cell.rect;
  for (let row = 0; row < h; row += 1) {
    let source = start + row * w;
    const end = source + w;
    for (let dest = corner + row * width; source < end; source += 1, dest += 1) {
      const value = planes[source] ?? 0;
      if (value === 0) continue;
      const alpha = planes[pixels + source] ?? 0;
      const ink = inks[value] ?? 0;
      words[dest] = alpha === OPAQUE ? ink : softened(ink, alpha);
    }
  }
}

function add(values: Int32Array, at: number, amount: number): void {
  values[at] = ((values[at] ?? 0) + amount) | 0;
}

function squeezeRow({ spread, full, line }: Brush, cell: Placed, row: number): void {
  const { first, near, far } = spread;
  const [x, , w] = cell.rect;
  line.fill(0, 0, (cell.w + 1) * 2);
  for (let col = 0; col < w; col += 1) {
    const ink = full[row * w + col] ?? 0;
    if (ink === 0) continue;
    const at = ((first[x + col] ?? 0) - cell.x0) * 2;
    const evens = ink & EVENS;
    const odds = (ink >>> 8) & EVENS;
    const nearShare = near[x + col] ?? 0;
    const farShare = far[x + col] ?? 0;
    add(line, at, Math.imul(evens, nearShare));
    add(line, at + 1, Math.imul(odds, nearShare));
    add(line, at + 2, Math.imul(evens, farShare));
    add(line, at + 3, Math.imul(odds, farShare));
  }
}

function addLine({ sums, line }: Brush, cell: Placed, { row, share }: { row: number; share: number }): void {
  if (share === 0) return;
  const stride = cell.w * 2;
  for (let i = 0; i < stride; i += 1) add(sums, row * stride + i, Math.imul(line[i] ?? 0, share));
}

function wholePixels(sum: number): number {
  return (((sum + HALF_PIXEL) | 0) >>> WHOLE_PIXEL_SHIFT) & EVENS;
}

function shrinkCell({ words, width, corner }: Sheet, brush: Brush, cell: Placed): void {
  const { spread, full, sums, inks } = brush;
  const [, y, w, h] = cell.rect;
  full.fill(0, 0, w * h);
  inkCell({ words: full, width: w, corner: 0 }, inks, cell);
  sums.fill(0, 0, cell.w * cell.h * 2);
  for (let row = 0; row < h; row += 1) {
    squeezeRow(brush, cell, row);
    const top = (spread.first[y + row] ?? 0) - cell.y0;
    addLine(brush, cell, { row: top, share: spread.near[y + row] ?? 0 });
    addLine(brush, cell, { row: top + 1, share: spread.far[y + row] ?? 0 });
  }
  for (let row = 0; row < cell.h; row += 1) {
    const dest = corner + row * width;
    const from = row * cell.w * 2;
    for (let col = 0; col < cell.w; col += 1)
      words[dest + col] = wholePixels(sums[from + col * 2] ?? 0) | (wholePixels(sums[from + col * 2 + 1] ?? 0) << 8);
  }
}

function paintCell(page: MatchPage, brush: Brush, plan: { cell: Placed; scale: number }): void {
  const { cell, scale } = plan;
  const words = wordsOf(page.pixels);
  const corner = cell.py * page.width + cell.px;
  if (scale !== 1) {
    shrinkCell({ words, width: page.width, corner }, brush, cell);
    return;
  }
  const [x, y] = cell.rect;
  inkCell({ words, width: page.width, corner: corner + (y - cell.y0) * page.width + x - cell.x0 }, brush.inks, cell);
}

export function buildMatchAtlas(input: MatchAtlasInput): MatchAtlas {
  const { size, scale } = input;
  const plan = planSmoothAtlas({ ...input, names: Object.keys(input.layer.frames) });
  const pages = plan.heights.map((height) => ({ width: plan.width, height, pixels: new Uint8Array(plan.width * height * CHANNELS) }));
  const most = (size: (cell: Placed) => number) => Math.max(1, ...plan.placed.map((cell) => size(cell)));
  const brush: Brush = {
    spread: spreadOver(size, scale),
    inks: inkTable(plan.table),
    full: new Uint32Array(scale === 1 ? 0 : most(({ rect }) => rect[2] * rect[3])),
    line: new Int32Array(most((cell) => (cell.w + 1) * 2)),
    sums: new Int32Array(most((cell) => cell.w * cell.h * 2)),
  };
  for (const cell of plan.placed) {
    const page = pages[cell.page];
    if (page) paintCell(page, brush, { cell, scale });
  }
  return { size: size * scale, pages, frames: atlasFrames(plan) };
}
