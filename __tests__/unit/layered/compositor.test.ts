import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { z } from "zod";
import { classicPalette, LAYER_FILE, parseLayeredModels, portraitFrames, type LayerData } from "../../../src/boundary/layeredArt";
import { readLayerFiles, readLayerIndex } from "../../../scripts/sprites/spriteFiles";
import { parseJson } from "../../../src/boundary/json";
import { composeFrame } from "../../../src/game/presentation/layered/compose";
import { finishFrame } from "../../../src/game/presentation/layered/finish";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { buildLookAtlas } from "../../../src/game/presentation/layered/lookAtlas";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { colourTable } from "../../../src/game/presentation/layered/paint";
import { buildMatchAtlas } from "../../../src/game/presentation/layered/matchAtlas";
import { standFrameFor, standFrames } from "../../../src/game/presentation/layered/standFrames";
import { atlasFrames, buildSmoothAtlas, planSmoothAtlas } from "../../../src/game/presentation/layered/smoothAtlas";
import manifest from "../../../src/game/presentation/spriteManifest.json";

const golden = z.object({ frame: z.string(), layers: z.array(z.string()), rle: z.array(z.tuple([z.number(), z.number()])) });
const goldens = z.record(z.string(), golden);

function readLayer(model: string, body: string, name: string): LayerData {
  return readLayerFiles(`public/sprites/bloodbowl/${model}/layered/${body}/${name}`);
}

function expand(rle: readonly (readonly [number, number])[]): number[] {
  return rle.flatMap(([value, count]) => Array.from({ length: count }, () => value));
}

const ALL_MODELS = [...parseLayeredModels(manifest)];
const MODELS = ALL_MODELS.filter(([, art]) => classicPalette(art) !== null).map(([model]) => model);
const SMOOTH_MODELS = ALL_MODELS.filter(([, art]) => classicPalette(art) === null).map(([model]) => model);

function paletteOf(model: string) {
  return fixtureValue(classicPalette(fixtureValue(layeredArt(model))));
}

describe("the game's compositor matches the sprite factory", () => {
  for (const model of MODELS) {
    const path = `__tests__/fixtures/layered/${model}.golden.json`;
    it(`rebuilds ${model}'s own look exactly`, () => {
      expect(existsSync(path), `${path} is missing`).toBe(true);
      const art = fixtureValue(layeredArt(model));
      const bodies = Object.entries(parseJson(readFileSync(path, "utf8"), goldens));
      for (const [body, expected] of bodies) {
        const layers = expected.layers.map((name) => readLayer(model, body, name));
        const shades = expected.layers.slice(1).filter((name) => art.layered.bodies[body]?.includes(`${name}~shade`))
          .map((name) => readLayer(model, body, `${name}~shade`));
        const done = finishFrame(composeFrame({ layers, shades }, expected.frame), paletteOf(model));
        const full = new Int16Array(art.frame * art.frame).fill(-1);
        for (let row = 0; row < done.height; row += 1) {
          full.set(done.pixels.subarray(row * done.width, (row + 1) * done.width), (done.y + row) * art.frame + done.x);
        }
        expect([...full]).toEqual(expand(expected.rle));
      }
    });
  }
});

describe("colourTable", () => {
  const palette = {
    colors: ["#000000", "#102030", "#405060", "#708090", "#a0b0c0", "#d0e0f0"],
    keep: [],
    darker: [],
    rampDark: [],
    outline: 0,
    void: 0,
    kit: { kit1: [1, 2, 3], kit2: [4] },
  };
  const table = colourTable(palette, { primary: 0x8b0000, secondary: 0x00ff00 });
  const entry = (index: number) => [...table.subarray(index * 4, index * 4 + 4)];

  it("paints the kit indices with the team colour ramp", () => {
    expect(entry(1)).toEqual([86, 8, 22, 255]);
    expect(entry(2)).toEqual([127, 2, 6, 255]);
    expect(entry(3)).toEqual([183, 90, 82, 255]);
    expect(entry(4)).toEqual([15, 137, 22, 255]);
  });

  it("keeps every other index at its palette colour", () => {
    expect(entry(0)).toEqual([0, 0, 0, 255]);
    expect(entry(5)).toEqual([208, 224, 240, 255]);
  });
});

function fullAtlas(model: string) {
  const art = layeredArt(model);
  if (!art) throw new Error(`no layered art for ${model}`);
  const look = resolveLook(art, undefined);
  const read = (name: string) => readLayer(model, look.body, name);
  const names = Object.entries(art.animations).flatMap(([anim, count]) =>
    ["s", "se", "e", "ne", "n", "nw", "w", "sw"].flatMap((facing) => Array.from({ length: count }, (_, i) => `${anim}/${facing}/${String(i)}`))
  );
  const atlas = buildLookAtlas({
    look: { layers: look.layers.map((element) => read(element)), shades: look.shades.map((element) => read(element)) },
    names,
    size: art.frame,
    palette: paletteOf(model),
    colors: { primary: 0x8b0000, secondary: 0xffffff },
  });
  return { atlas, names };
}

function outsideTheirPage(atlas: ReturnType<typeof fullAtlas>["atlas"]) {
  return Object.entries(atlas.frames).filter(([, r]) => {
    const page = atlas.pages[r.page];
    return !page || r.x < 0 || r.y < 0 || r.x + r.w > page.width || r.y + r.h > page.height;
  });
}

const fitsOneTexture = (page: { width: number; height: number }) =>
  page.width === 4096 && page.height <= 4096;

describe("buildLookAtlas", () => {
  it("preserves the rendered outline, holes and ground offset when the coach changes both colours", () => {
    const palette = {
      colors: ["#161020", "#ffffff", "#ffffff", "#bb7755"],
      keep: [], darker: [], rampDark: [], outline: 0, void: 0,
      kit: { kit1: [1], kit2: [2] }, prefinished: true,
    };
    const base: LayerData = {
      frames: { "idle/e/0": [12, 19, 3, 2, 1] }, pixels: 7,
      planes: new Uint8Array([0, 1, 2, 1, 0, 4, 3, ...new Uint8Array(14)]),
    };
    const atlas = buildLookAtlas({
      look: { layers: [base], shades: [] }, names: ["idle/e/0"], size: 32, palette,
      colors: { primary: 0x8b0000, secondary: 0x00ff00 },
    });
    expect(atlas.frames["idle/e/0"]).toMatchObject({ sx: 12, sy: 19, w: 3, h: 2 });
    const { pixels, width } = fixtureValue(atlas.pages[0]);
    expect([...pixels.subarray(0, 12)]).toEqual([22, 16, 32, 255, 86, 8, 22, 255, 22, 16, 32, 255]);
    expect([...pixels.subarray(width * 4, width * 4 + 12)]).toEqual([0, 0, 0, 0, 187, 119, 85, 255, 15, 137, 22, 255]);
  });

  it.each([
    { model: "banshee", pages: 1 },
    { model: "bloodthirster", pages: 2 },
  ])("packs $model into $pages page(s) that each fit a 4096 texture, with a rect for every frame", ({ model, pages }) => {
    const { atlas, names } = fullAtlas(model);
    expect(atlas.pages).toHaveLength(pages);
    expect(atlas.pages.every((page) => fitsOneTexture(page))).toBe(true);
    expect(Object.keys(atlas.frames).sort((a, b) => a.localeCompare(b))).toEqual(
      [...names].sort((a, b) => a.localeCompare(b))
    );
    expect(outsideTheirPage(atlas)).toEqual([]);
  });
});

function sameRects(small: string, full: Readonly<Record<string, readonly number[]>>, wanted: readonly string[]): boolean {
  const got = readLayerIndex(small).frames;
  const same = wanted.every((frame) => got[frame]?.slice(0, 4).join(",") === full[frame]?.slice(0, 4).join(","));
  return same && Object.keys(got).length === wanted.length;
}

function smoothPortraitMismatches(model: string, bodies: readonly string[]): string[] {
  const idle = fixtureValue(layeredArt(model)).animations["idle"] ?? 0;
  const motion = Array.from({ length: idle }, (_, i) => [`idle/se/${String(i)}`, `idle/e/${String(i)}`]).flat();
  return bodies.flatMap((body) => {
    const base = `public/sprites/bloodbowl/${model}/layered/${body}`;
    const full = readLayerIndex(`${base}/base`).frames;
    const hero = readLayerIndex(`${base}/portrait/hero-motion`).frames;
    const heroFrames = motion.filter((frame) => frame.startsWith("idle/se/"));
    return [
      sameRects(`${base}/portrait/hero-motion`, hero, heroFrames) ? [] : `${base}/portrait/hero-motion does not hold every idle/se frame`,
      sameRects(`${base}/portrait/hero`, hero, ["idle/se/0"]) ? [] : `${base}/portrait/hero is not the first hero frame`,
      sameRects(`${base}/portrait/base`, full, ["idle/se/0", "idle/e/0"]) ? [] : `${base}/portrait/base is not the first idle/se and idle/e frame`,
      sameRects(`${base}/portrait/motion`, full, motion) ? [] : `${base}/portrait/motion does not hold every idle/se and idle/e frame`,
    ].flat();
  });
}

function portraitMismatches(model: string): string[] {
  const art = layeredArt(model);
  if (!art) return [`${model} has no layered art`];
  if (!classicPalette(art)) return smoothPortraitMismatches(model, Object.keys(art.layered.bodies));
  return Object.entries(art.layered.bodies).flatMap(([body, names]) =>
    names.flatMap((name) => {
      const base = `public/sprites/bloodbowl/${model}/layered/${body}`;
      const small = `${base}/portrait/${name}`;
      if (!existsSync(`${small}${LAYER_FILE}`)) return `${small} is missing`;
      const full = readLayerIndex(`${base}/${name}`).frames;
      const wanted = portraitFrames(art)
        .flatMap((i) => [`idle/se/${String(i)}`, `idle/e/${String(i)}`])
        .filter((frame) => name === "base" || full[frame] !== undefined);
      return sameRects(small, full, wanted) ? [] : `${small} does not hold the idle/se and idle/e frames`;
    })
  );
}

describe("portrait layers", () => {
  it.each([...MODELS, ...SMOOTH_MODELS])("give every layer of %s a portrait copy with its idle/se and idle/e frames", (model) => {
    expect(portraitMismatches(model)).toEqual([]);
  });

  it("draw banshee's portrait exactly as the full layers do", () => {
    const art = fixtureValue(layeredArt("banshee"));
    const look = resolveLook(art, undefined);
    const draw = (folder: string) => {
      const read = (name: string) => readLayer("banshee", folder, name);
      return buildLookAtlas({
        look: { layers: look.layers.map((element) => read(element)), shades: look.shades.map((element) => read(element)) },
        names: portraitFrames(art).map((i) => `idle/se/${String(i)}`),
        size: art.frame,
        palette: paletteOf("banshee"),
        colors: { primary: 0x8b0000, secondary: 0xffffff },
      });
    };
    const full = draw(look.body);
    const small = draw(`${look.body}/portrait`);
    expect(small.frames).toEqual(full.frames);
    expect(small.pages.map((page) => Buffer.from(page.pixels).equals(Buffer.from(fixtureValue(full.pages[0]).pixels)))).toEqual([true]);
  });
});

describe("buildSmoothAtlas", () => {
  const palette = { colors: ["#102030", "#ffffff", "#ffffff"], kit1: [1], kit2: [2], tones: [0.78] };
  const colors = { primary: 0x8b0000, secondary: 0x00ff00 };

  it("paints each pixel from the player's palette with its soft alpha and tints the kit", () => {
    const layer: LayerData = {
      frames: { "idle/e/0": [5, 9, 3, 1, 0] },
      pixels: 3,
      planes: new Uint8Array([1, 2, 3, 255, 128, 64, 0, 0, 0]),
      palette,
    };
    const atlas = buildSmoothAtlas({ layer, palette, names: ["idle/e/0"], size: 16, colors, scale: 1 });
    expect(atlas.frames["idle/e/0"]).toEqual({ page: 0, x: 0, y: 0, w: 5, h: 3, sx: 4, sy: 8 });
    const { pixels, width } = fixtureValue(atlas.pages[0]);
    expect([...pixels.subarray(width * 4, width * 4 + 20)]).toEqual([
      0, 0, 0, 0, 16, 32, 48, 255, 139, 0, 0, 128, 0, 255, 0, 64, 0, 0, 0, 0,
    ]);
  });

  it("cuts aligned, padded cells for a scaled atlas so each frame lands on whole pixels", () => {
    const layer: LayerData = {
      frames: { "idle/e/0": [8, 9, 3, 2, 0], "idle/e/1": [21, 3, 5, 6, 6] },
      pixels: 36,
      planes: new Uint8Array(108),
      palette,
    };
    const plan = planSmoothAtlas({ layer, palette, names: ["idle/e/0", "idle/e/1"], size: 32, colors, scale: 0.625 });
    expect(atlasFrames(plan)).toEqual({
      "idle/e/0": { page: 0, x: 0, y: 0, w: 10, h: 10, sx: 0, sy: 0 },
      "idle/e/1": { page: 0, x: 0, y: 10, w: 10, h: 10, sx: 10, sy: 0 },
    });
  });
});

describe("buildMatchAtlas", () => {
  const palette = { colors: ["#c86432", "#ffffff", "#ffffff"], kit1: [1], kit2: [2], tones: [0.78] };
  const colors = { primary: 0x8b0000, secondary: 0x00ff00 };
  const square = (rect: readonly [number, number], alpha: readonly number[]): LayerData => ({
    frames: { "idle/e/0": [rect[0], rect[1], 2, 2, 0] },
    pixels: 4,
    planes: new Uint8Array([1, 1, 1, 2, ...alpha, 0, 0, 0, 0]),
    palette,
  });

  it("stores each pixel ready for the graphics card, with its colour already faded by its alpha", () => {
    const atlas = buildMatchAtlas({ layer: square([5, 9], [255, 128, 0, 255]), palette, size: 16, colors, scale: 1 });
    expect(atlas.size).toBe(16);
    expect(atlas.frames["idle/e/0"]).toEqual({ page: 0, x: 0, y: 0, w: 4, h: 4, sx: 4, sy: 8 });
    const { pixels, width } = fixtureValue(atlas.pages[0]);
    const row = (y: number) => [...pixels.subarray((y * width + 1) * 4, (y * width + 3) * 4)];
    expect(row(1)).toEqual([200, 100, 50, 255, 100, 50, 25, 128]);
    expect(row(2)).toEqual([0, 0, 0, 0, 139, 0, 0, 255]);
  });

  it("averages four source pixels into one at half size", () => {
    const atlas = buildMatchAtlas({ layer: square([8, 8], [255, 255, 255, 255]), palette, size: 16, colors, scale: 0.5 });
    const frame = fixtureValue(atlas.frames["idle/e/0"]);
    const { pixels, width } = fixtureValue(atlas.pages[0]);
    const at = ((4 - frame.sy + frame.y) * width + 4 - frame.sx + frame.x) * 4;
    expect([...pixels.subarray(at, at + 4)]).toEqual([185, 75, 38, 255]);
    expect(pixels.reduce((sum, value) => sum + value, 0)).toBe(185 + 75 + 38 + 255);
  });

  it("spreads an edge pixel over both screen pixels it covers at five eighths size", () => {
    const layer: LayerData = { frames: { "idle/e/0": [9, 8, 1, 1, 0] }, pixels: 1, planes: new Uint8Array([1, 255, 0]), palette };
    const atlas = buildMatchAtlas({ layer, palette, size: 16, colors, scale: 0.625 });
    const frame = fixtureValue(atlas.frames["idle/e/0"]);
    const { pixels, width } = fixtureValue(atlas.pages[0]);
    const at = ((5 - frame.sy + frame.y) * width + 5 - frame.sx + frame.x) * 4;
    expect([...pixels.subarray(at, at + 8)]).toEqual([47, 23, 12, 60, 31, 16, 8, 40]);
  });
});

describe("standing frames shown before a player's art arrives", () => {
  it("cuts one standing and one lying frame for each facing", () => {
    expect(standFrames(16).slice(0, 4)).toEqual(["idle/s/0", "fall/s/15", "idle/se/0", "fall/se/15"]);
    expect(standFrames(16)).toHaveLength(16);
  });

  it.each([
    ["run/nw/7", "idle/nw/0"],
    ["idle/e/40", "idle/e/0"],
    ["fall/e/7", "idle/e/0"],
    ["fall/e/8", "fall/e/15"],
    ["fall/e/15", "fall/e/15"],
  ])("shows %s as %s", (wanted, shown) => {
    expect(standFrameFor(wanted, 16)).toBe(shown);
  });
});
