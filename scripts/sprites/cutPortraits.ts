import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decompress } from "fzstd";
import { LAYER_FILE, readLayerBlob, type FrameRect, type LayerData } from "../../src/boundary/layeredArt";
import { byCodeUnit } from "../../src/game/core/order";
import { packLayer, readLayerFiles, sameLayer } from "./spriteFiles";

const SPRITES = fileURLToPath(new URL("../../public/sprites/bloodbowl", import.meta.url));
const PORTRAIT = "portrait";
const PORTRAIT_FRAMES = ["idle/se/", "idle/e/"] as const;
const PLANES = 3;

function portraitLayer(layer: LayerData): LayerData {
  const names = Object.keys(layer.frames)
    .filter((name) => PORTRAIT_FRAMES.some((prefix) => name.startsWith(prefix)))
    .sort(byCodeUnit);
  const frames: Record<string, FrameRect> = {};
  let pixels = 0;
  for (const name of names) {
    const rect = layer.frames[name];
    if (!rect) continue;
    frames[name] = [rect[0], rect[1], rect[2], rect[3], pixels];
    pixels += rect[2] * rect[3];
  }
  const planes = new Uint8Array(pixels * PLANES);
  for (const name of names) {
    const source = layer.frames[name];
    const target = frames[name];
    if (!source || !target) continue;
    const size = source[2] * source[3];
    for (let plane = 0; plane < PLANES; plane += 1) {
      const from = plane * layer.pixels + source[4];
      planes.set(layer.planes.subarray(from, from + size), plane * pixels + target[4]);
    }
  }
  return { frames, pixels, planes };
}

function cutBody(body: string): number {
  let written = 0;
  for (const file of readdirSync(body)) {
    if (!file.endsWith(LAYER_FILE)) continue;
    const base = path.join(body, file.slice(0, -LAYER_FILE.length));
    const small = portraitLayer(readLayerFiles(base));
    const packed = packLayer(small);
    const target = path.join(body, PORTRAIT, file);
    if (!sameLayer(small, readLayerBlob(decompress(packed), target))) {
      throw new Error(`${target} does not read back the same after packing`);
    }
    writeFileSync(target, packed);
    written += 1;
  }
  return written;
}

const named = process.argv.slice(2);
const models = named.length > 0 ? named : readdirSync(SPRITES);
let layers = 0;
for (const model of models) {
  const layered = path.join(SPRITES, model, "layered");
  if (!existsSync(layered)) continue;
  for (const body of readdirSync(layered)) {
    if (existsSync(path.join(layered, body, PORTRAIT))) layers += cutBody(path.join(layered, body));
  }
}
console.log(`cut ${String(layers)} portrait layers with ${PORTRAIT_FRAMES.join(" and ")} idle frames`);
