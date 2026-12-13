import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fixtureValue } from "../../../src/testing/fixtureValue";
import { z } from "zod";
import { LAYER_FILE, parseLayeredModels, portraitFrames, type LayerData } from "../../../src/boundary/layeredArt";
import { readLayerFiles, readLayerIndex } from "../../../scripts/sprites/spriteFiles";
import { parseJson } from "../../../src/boundary/json";
import { composeFrame } from "../../../src/game/presentation/layered/compose";
import { finishFrame } from "../../../src/game/presentation/layered/finish";
import { layeredArt } from "../../../src/game/presentation/layered/layeredModels";
import { buildLookAtlas } from "../../../src/game/presentation/layered/lookAtlas";
import { resolveLook } from "../../../src/game/presentation/layered/looks";
import { colourTable } from "../../../src/game/presentation/layered/paint";
import manifest from "../../../src/game/presentation/spriteManifest.json";

const golden = z.object({ frame: z.string(), layers: z.array(z.string()), rle: z.array(z.tuple([z.number(), z.number()])) });
const goldens = z.record(z.string(), golden);

function readLayer(model: string, body: string, name: string): LayerData {
  return readLayerFiles(`public/sprites/bloodbowl/${model}/layered/${body}/${name}`);
}

function expand(rle: readonly (readonly [number, number])[]): number[] {
  return rle.flatMap(([value, count]) => Array.from({ length: count }, () => value));
}

const MODELS = [...parseLayeredModels(manifest).keys()];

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
        const done = finishFrame(composeFrame({ layers, shades }, expected.frame), art.layered.palette);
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
    palette: art.layered.palette,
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
    { model: "thrall", pages: 1 },
    { model: "treeman", pages: 2 },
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

function portraitMismatches(model: string): string[] {
  const art = layeredArt(model);
  if (!art) return [`${model} has no layered art`];
  return Object.entries(art.layered.bodies).flatMap(([body, names]) =>
    names.flatMap((name) => {
      const base = `public/sprites/bloodbowl/${model}/layered/${body}`;
      const small = `${base}/portrait/${name}`;
      if (!existsSync(`${small}${LAYER_FILE}`)) return `${small} is missing`;
      const full = readLayerIndex(`${base}/${name}`).frames;
      const wanted = portraitFrames(art)
        .flatMap((i) => [`idle/se/${String(i)}`, `idle/e/${String(i)}`])
        .filter((frame) => name === "base" || full[frame] !== undefined);
      const got = readLayerIndex(small).frames;
      const same = wanted.every((frame) => got[frame]?.slice(0, 4).join(',') === full[frame]?.slice(0, 4).join(','));
      return same && Object.keys(got).length === wanted.length ? [] : `${small} does not hold the idle/se and idle/e frames`;
    })
  );
}

describe("portrait layers", () => {
  it.each(MODELS)("give every layer of %s a portrait copy with its idle/se and idle/e frames", (model) => {
    expect(portraitMismatches(model)).toEqual([]);
  });

  it("draw thrall's portrait exactly as the full layers do", () => {
    const art = fixtureValue(layeredArt("thrall"));
    const look = resolveLook(art, undefined);
    const draw = (folder: string) => {
      const read = (name: string) => readLayer("thrall", folder, name);
      return buildLookAtlas({
        look: { layers: look.layers.map((element) => read(element)), shades: look.shades.map((element) => read(element)) },
        names: portraitFrames(art).map((i) => `idle/se/${String(i)}`),
        size: art.frame,
        palette: art.layered.palette,
        colors: { primary: 0x8b0000, secondary: 0xffffff },
      });
    };
    const full = draw(look.body);
    const small = draw(`${look.body}/portrait`);
    expect(small.frames).toEqual(full.frames);
    expect(small.pages.map((page) => Buffer.from(page.pixels).equals(Buffer.from(fixtureValue(full.pages[0]).pixels)))).toEqual([true]);
  });
});
