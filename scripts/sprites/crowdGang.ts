import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { parseLayeredModels } from "../../src/boundary/layeredArt";
import { gangFrames, type ThugName, THUGS } from "../../src/game/presentation/crowdGang";
import { buildSmoothAtlas } from "../../src/game/presentation/layered/smoothAtlas";
import manifest from "../../src/game/presentation/spriteManifest.json";
import { encodePng, readLayerFiles } from "./spriteFiles";

const CLOTHES: Record<ThugName, { model: string; primary: number; secondary: number }> = {
  elf: { model: "union_lineman", primary: 0xe8e2cf, secondary: 0xc89b3c },
  orc: { model: "orc_lineman", primary: 0x6b4a2e, secondary: 0xb09a5e },
  goblin: { model: "goblin_lineman", primary: 0x7a2f2f, secondary: 0xb09a5e },
};
const OUTPUT = "public/sprites/crowd-gang";
const art = parseLayeredModels(manifest);

function bake(name: ThugName): void {
  const { model, ...colors } = CLOTHES[name];
  const layer = readLayerFiles(`public/sprites/bloodbowl/${model}/layered/m/base`);
  const { frame } = art.get(model) ?? {};
  if (!frame || !layer.palette) throw new Error(`${model} has no smooth art`);
  const moves = `scripts/sprites/smooth/crowd/${name}`;
  const { pages, frames } = buildSmoothAtlas({
    layer,
    ...(existsSync(`${moves}.layer`) && { dodge: keepFacings(readLayerFiles(moves), gangFrames(name)) }),
    palette: layer.palette,
    names: gangFrames(name),
    size: frame,
    colors,
    scale: 1,
  });
  const [page, ...more] = pages;
  if (!page || more.length > 0) throw new Error(`The crowd's ${name} must fit on one page`);
  const size = { w: frame, h: frame };
  const cells = new Map(
    Object.entries(frames).map(([cell, { x, y, w, h, sx, sy }]) => [
      cell,
      { frame: { x, y, w, h }, rotated: false, trimmed: true, spriteSourceSize: { x: sx, y: sy, w, h }, sourceSize: size },
    ] as const)
  );
  const pixels = Buffer.from(page.pixels.buffer, page.pixels.byteOffset, page.pixels.byteLength);
  writeFileSync(`${OUTPUT}/${name}.png`, encodePng({ width: page.width, height: page.height, pixels }));
  writeFileSync(
    `${OUTPUT}/${name}.json`,
    JSON.stringify({ frames: Object.fromEntries(cells), meta: { image: `${name}.png`, scale: "1", size: { w: page.width, h: page.height } } })
  );
}

function keepFacings(moves: ReturnType<typeof readLayerFiles>, wanted: readonly string[]) {
  const kept = Object.entries(moves.frames).filter(([frame]) => wanted.includes(frame));
  return { ...moves, frames: Object.fromEntries(kept) };
}

mkdirSync(OUTPUT, { recursive: true });
for (const name of THUGS) bake(name);
