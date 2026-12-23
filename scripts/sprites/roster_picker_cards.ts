import { mkdirSync, writeFileSync } from "node:fs";
import { classicPalette, parseLayeredModels, type LayeredModel, type LayerData } from "../../src/boundary/layeredArt";
import { getAvailableRosterNames } from "../../src/data/RosterTemplates";
import { composeFrame } from "../../src/game/presentation/layered/compose";
import { finishFrame } from "../../src/game/presentation/layered/finish";
import { resolveLook } from "../../src/game/presentation/layered/looks";
import { colourTable } from "../../src/game/presentation/layered/paint";
import { smoothColourTable } from "../../src/game/presentation/layered/smoothAtlas";
import { catalogueLineup, rosterLineupArt, SECRET_COLORS, type RosterLineupArt } from "../../src/game/presentation/rosterLineup";
import secretLeagueModels from "../../src/data/community/secretLeagueModels.json";
import secretLeagueRosters from "../../src/data/community/secretLeague2025.json";
import manifest from "../../src/game/presentation/spriteManifest.json";
import { lineupSpots } from "../../src/game/presentation/lineupSpots";
import { encodePng, readLayerFiles } from "./spriteFiles";
import type { PlayerAppearance } from "../../src/types/Player";
import type { TeamColors } from "../../src/types/Team";

const RATIO = 2;
const WIDTH = 220 * RATIO;
const HEIGHT = 126 * RATIO;
const MAX_SCALE = 0.72;
const FRAME = "idle/e/0";
const OUTPUT = "public/sprites/roster-picker";

const layered = parseLayeredModels(manifest);

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface Figure {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rgba: Float32Array;
  readonly box: Box;
  readonly smooth: boolean;
}

function smoothFigure(art: LayeredModel, base: string, colors: TeamColors): Figure {
  const layer = readLayerFiles(`${base}/portrait/base`);
  const rect = layer.frames[FRAME];
  if (!rect || !layer.palette) throw new Error(`${base} has no smooth ${FRAME}`);
  const [x, y, width, height, start] = rect;
  const table = smoothColourTable(layer.palette, colors);
  const rgba = new Float32Array(width * height * 4);
  for (let p = 0; p < width * height; p += 1) {
    const value = layer.planes[start + p] ?? 0;
    const alpha = (layer.planes[layer.pixels + start + p] ?? 0) / 255;
    for (let c = 0; c < 3; c += 1) rgba[p * 4 + c] = (table[value * 3 + c] ?? 0) * alpha;
    rgba[p * 4 + 3] = alpha;
  }
  const box = { left: Math.max(0, x - 1), top: Math.max(0, y - 1), right: Math.min(art.frame, x + width + 1), bottom: Math.min(art.frame, y + height + 1) };
  return { x, y, width, height, rgba, box, smooth: true };
}

function classicFigure(art: LayeredModel, base: string, colors: TeamColors): Figure {
  const palette = classicPalette(art);
  if (!palette) throw new Error(`${base} is not classic art`);
  const look = resolveLook(art, undefined);
  const read = (name: string): LayerData => readLayerFiles(`${base}/${name}`);
  const frame = finishFrame(composeFrame({ layers: look.layers.map((name) => read(name)), shades: look.shades.map((name) => read(name)) }, FRAME), palette);
  const table = colourTable(palette, colors);
  const rgba = new Float32Array(frame.width * frame.height * 4);
  for (const [p, value] of frame.pixels.entries()) {
    if (value < 0) continue;
    for (let c = 0; c < 3; c += 1) rgba[p * 4 + c] = table[value * 4 + c] ?? 0;
    rgba[p * 4 + 3] = 1;
  }
  const box = { left: frame.x, top: frame.y, right: frame.x + frame.width, bottom: frame.y + frame.height };
  return { x: frame.x, y: frame.y, width: frame.width, height: frame.height, rgba, box, smooth: false };
}

function figureOf(model: string, colors: TeamColors, appearance: PlayerAppearance | undefined): Figure {
  const art = layered.get(model);
  if (!art) throw new Error(`No layered art for ${model}`);
  const base = `public/sprites/bloodbowl/${model}/layered/${resolveLook(art, appearance).body}`;
  return classicPalette(art) ? classicFigure(art, base, colors) : smoothFigure(art, base, colors);
}

function texel(figure: Figure, at: { x: number; y: number }, channel: number): number {
  const { width, height, rgba } = figure;
  const x0 = Math.floor(at.x);
  const y0 = Math.floor(at.y);
  const fx = at.x - x0;
  const fy = at.y - y0;
  const read = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : (rgba[(y * width + x) * 4 + channel] ?? 0));
  const top = read(x0, y0) * (1 - fx) + read(x0 + 1, y0) * fx;
  const bottom = read(x0, y0 + 1) * (1 - fx) + read(x0 + 1, y0 + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}

function sample(figure: Figure, at: { x: number; y: number }, channel: number): number {
  if (!figure.smooth) return texel(figure, { x: Math.floor(at.x), y: Math.floor(at.y) }, channel);
  const offsets = [-0.25, 0.25];
  return offsets.reduce((sum, dy) => sum + offsets.reduce((row, dx) => row + texel(figure, { x: at.x + dx - 0.5, y: at.y + dy - 0.5 }, channel), 0), 0) / 4;
}

function stamp(canvas: Float32Array, figure: Figure, spot: ReturnType<typeof lineupSpots>[number]): void {
  const { box } = figure;
  const scale = Math.min(MAX_SCALE, spot.height / Math.max(1, box.bottom - box.top)) * RATIO;
  const left = spot.x * RATIO - ((box.left + box.right) / 2) * scale + figure.x * scale;
  const top = spot.foot * RATIO - box.bottom * scale + figure.y * scale;
  for (let y = Math.max(0, Math.floor(top)); y < Math.min(HEIGHT, Math.ceil(top + figure.height * scale)); y += 1) {
    for (let x = Math.max(0, Math.floor(left)); x < Math.min(WIDTH, Math.ceil(left + figure.width * scale)); x += 1) {
      const at = { x: (x + 0.5 - left) / scale, y: (y + 0.5 - top) / scale };
      const alpha = sample(figure, at, 3);
      if (alpha <= 0) continue;
      const o = (y * WIDTH + x) * 4;
      for (let c = 0; c < 3; c += 1) canvas[o + c] = sample(figure, at, c) + (canvas[o + c] ?? 0) * (1 - alpha);
      canvas[o + 3] = alpha + (canvas[o + 3] ?? 0) * (1 - alpha);
    }
  }
}

function still(art: RosterLineupArt): Buffer {
  const figures = art.models
    .map((model, index) => figureOf(model, art.colors, art.appearances?.[index]))
    .sort((a, b) => (b.box.bottom - b.box.top) - (a.box.bottom - a.box.top));
  const canvas = new Float32Array(WIDTH * HEIGHT * 4);
  const spots = lineupSpots(art.models[0]);
  for (const [i, figure] of figures.entries()) {
    const spot = spots[i];
    if (!spot) throw new Error("Lineup has too many players");
    stamp(canvas, figure, spot);
  }
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4);
  for (let p = 0; p < WIDTH * HEIGHT; p += 1) {
    const alpha = canvas[p * 4 + 3] ?? 0;
    if (alpha <= 0) continue;
    for (let c = 0; c < 3; c += 1) pixels[p * 4 + c] = Math.round(Math.min(255, (canvas[p * 4 + c] ?? 0) / alpha));
    pixels[p * 4 + 3] = Math.round(Math.min(1, alpha) * 255);
  }
  return encodePng({ pixels, width: WIDTH, height: HEIGHT });
}

const secretModels: Record<string, Record<string, string>> = secretLeagueModels;

function secretLineup(roster: (typeof secretLeagueRosters)[number]): RosterLineupArt {
  const preview = catalogueLineup(roster.name);
  if (preview) return preview;
  const models = secretModels[roster.name];
  if (!models) throw new Error(`No models listed for ${roster.name}`);
  const modelOf = (position: string) => {
    const model = models[position];
    if (!model) throw new Error(`No model for ${roster.name} ${position}`);
    return model;
  };
  const [first, ...rest] = roster.positions;
  if (!first) throw new Error("Cannot illustrate an empty roster");
  const dearest = [...rest].sort((a, b) => b.cost - a.cost);
  const picks = [first, ...dearest].slice(0, 7).map((p) => modelOf(p.name));
  const filler = modelOf(first.name);
  return { models: [...picks, ...Array.from({ length: 7 - picks.length }, () => filler)], colors: SECRET_COLORS };
}

mkdirSync(OUTPUT, { recursive: true });
for (const name of getAvailableRosterNames()) {
  const art = rosterLineupArt(name);
  if (!art) throw new Error(`Missing a position model for ${name}`);
  writeFileSync(`${OUTPUT}/${name}.png`, still(art));
}
mkdirSync(`${OUTPUT}/secret`, { recursive: true });
for (const roster of secretLeagueRosters) {
  writeFileSync(`${OUTPUT}/secret/${roster.name}.png`, still(secretLineup(roster)));
}
