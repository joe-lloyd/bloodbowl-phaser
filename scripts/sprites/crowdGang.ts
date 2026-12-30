import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { parseLayeredModels } from "../../src/boundary/layeredArt";
import { gangFrames, type ThugName, THUGS } from "../../src/game/presentation/crowdGang";
import { buildSmoothAtlas } from "../../src/game/presentation/layered/smoothAtlas";
import manifest from "../../src/game/presentation/spriteManifest.json";
import { encodePng, readLayerFiles } from "./spriteFiles";

interface Fan {
  model: string;
  primary: number;
  secondary: number;
}

interface Job {
  file: string;
  fan: Fan;
  names: string[];
  moves?: string;
}

const GANG: Record<ThugName, Fan> = {
  elf: { model: "union_lineman", primary: 0xe8e2cf, secondary: 0xc89b3c },
  orc: { model: "orc_lineman", primary: 0x6b4a2e, secondary: 0xb09a5e },
  goblin: { model: "goblin_lineman", primary: 0x7a2f2f, secondary: 0xb09a5e },
};
const THROWERS: Record<string, Fan> = {
  dwarf: { model: "troll_slayer", primary: 0x3d5a80, secondary: 0xc89b3c },
  darkElf: { model: "de_lineman", primary: 0x4b2d73, secondary: 0xb8b8c8 },
  troll: { model: "troll", primary: 0x7a4a2a, secondary: 0xd9c9a3 },
  halfling: { model: "halfling_hefty", primary: 0xb23a48, secondary: 0xf0e6d2 },
};
const art = parseLayeredModels(manifest);

function bake({ file, fan, names, moves }: Job): void {
  const { model, ...colors } = fan;
  const layer = readLayerFiles(`public/sprites/bloodbowl/${model}/layered/m/base`);
  const { frame } = art.get(model) ?? {};
  if (!frame || !layer.palette) throw new Error(`${model} has no smooth art`);
  const { pages, frames } = buildSmoothAtlas({
    layer,
    ...(moves && { dodge: keepFacings(readLayerFiles(moves), names) }),
    palette: layer.palette,
    names,
    size: frame,
    colors,
    scale: 1,
  });
  const [page, ...more] = pages;
  if (!page || more.length > 0) throw new Error(`${file} must fit on one page`);
  const size = { w: frame, h: frame };
  const cells = new Map(
    Object.entries(frames).map(([cell, { x, y, w, h, sx, sy }]) => [
      cell,
      { frame: { x, y, w, h }, rotated: false, trimmed: true, spriteSourceSize: { x: sx, y: sy, w, h }, sourceSize: size },
    ] as const)
  );
  const pixels = Buffer.from(page.pixels.buffer, page.pixels.byteOffset, page.pixels.byteLength);
  writeFileSync(`${file}.png`, encodePng({ width: page.width, height: page.height, pixels }));
  writeFileSync(
    `${file}.json`,
    JSON.stringify({ frames: Object.fromEntries(cells), meta: { image: basename(`${file}.png`), scale: "1", size: { w: page.width, h: page.height } } })
  );
}

function keepFacings(moves: ReturnType<typeof readLayerFiles>, wanted: readonly string[]) {
  const kept = Object.entries(moves.frames).filter(([frame]) => wanted.includes(frame));
  return { ...moves, frames: Object.fromEntries(kept) };
}

for (const folder of ["crowd-gang", "crowd-throwers"]) mkdirSync(`public/sprites/${folder}`, { recursive: true });
for (const name of THUGS) {
  const moves = `scripts/sprites/smooth/crowd/${name}`;
  bake({
    file: `public/sprites/crowd-gang/${name}`,
    fan: GANG[name],
    names: gangFrames(name),
    ...(existsSync(`${moves}.layer`) && { moves }),
  });
}
const drawn = readFileSync("rust/data/crowd-throwers.txt", "utf8").trim().split("\n").map((line) => line.split(" "));
for (const [name, fan] of Object.entries(THROWERS)) {
  const names = drawn.flatMap(([who, frame]) => (who === name && frame ? [frame] : []));
  bake({ file: `public/sprites/crowd-throwers/${name}`, fan, names });
}
