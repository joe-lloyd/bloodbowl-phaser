import { mkdirSync, writeFileSync } from "node:fs";
import { parseLayeredModels } from "../../src/boundary/layeredArt";
import { buildSmoothAtlas } from "../../src/game/presentation/layered/smoothAtlas";
import { CROWD_ORC_CLIPS, CROWD_ORC_FACINGS, crowdOrcFrame } from "../../src/game/presentation/crowdPunch";
import manifest from "../../src/game/presentation/spriteManifest.json";
import { encodePng, readLayerFiles } from "./spriteFiles";

const MODEL = "orc_lineman";

const art = parseLayeredModels(manifest).get(MODEL);
const layer = readLayerFiles(`public/sprites/bloodbowl/${MODEL}/layered/m/base`);
if (!art || !layer.palette) throw new Error(`${MODEL} has no smooth art`);
const OUTPUT = "public/sprites/crowd";
const JERKIN = { primary: 0x6b4a2e, secondary: 0xb09a5e };

const names = CROWD_ORC_FACINGS.flatMap((facing) =>
  Object.entries(CROWD_ORC_CLIPS).flatMap(([clip, frames]) => frames.map((frame) => crowdOrcFrame(clip, facing, frame)))
);
const { pages, frames } = buildSmoothAtlas({ layer, palette: layer.palette, names, size: art.frame, colors: JERKIN, scale: 1 });
const [page, ...more] = pages;
if (!page || more.length > 0) throw new Error("The crowd's orc must fit on one page");

const size = { w: art.frame, h: art.frame };
const cells = new Map(
  Object.entries(frames).map(([name, { x, y, w, h, sx, sy }]) => [
    name,
    { frame: { x, y, w, h }, rotated: false, trimmed: true, spriteSourceSize: { x: sx, y: sy, w, h }, sourceSize: size },
  ] as const)
);
mkdirSync(OUTPUT, { recursive: true });
writeFileSync(`${OUTPUT}/orc.png`, encodePng({ width: page.width, height: page.height, pixels: Buffer.from(page.pixels.buffer, page.pixels.byteOffset, page.pixels.byteLength) }));
writeFileSync(
  `${OUTPUT}/orc.json`,
  JSON.stringify({ frames: Object.fromEntries(cells), meta: { image: "orc.png", scale: "1", size: { w: page.width, h: page.height } } })
);
