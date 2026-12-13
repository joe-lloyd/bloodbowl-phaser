import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decompress } from "fzstd";
import { LAYER_FILE, SMOOTH, parseLayeredModels, portraitFrames, readLayerBlob } from "../../src/boundary/layeredArt";
import manifest from "../../src/game/presentation/spriteManifest.json";
import { packLayer, portraitOf, readLayerFiles, sameLayer } from "./spriteFiles";

const SPRITES = fileURLToPath(new URL("../../public/sprites/bloodbowl", import.meta.url));
const PORTRAIT = "portrait";

function cutBody(body: string, samples: readonly number[] | undefined): number {
  let written = 0;
  for (const file of readdirSync(body)) {
    if (!file.endsWith(LAYER_FILE)) continue;
    const base = path.join(body, file.slice(0, -LAYER_FILE.length));
    const small = portraitOf(readLayerFiles(base), samples);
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
const art = parseLayeredModels(manifest);
let layers = 0;
for (const model of models) {
  const layered = path.join(SPRITES, model, "layered");
  if (!existsSync(layered)) continue;
  const entry = art.get(model);
  if (entry?.layered.palette === SMOOTH) continue;
  const samples = entry && portraitFrames(entry);
  for (const body of readdirSync(layered)) {
    if (existsSync(path.join(layered, body, PORTRAIT))) layers += cutBody(path.join(layered, body), samples);
  }
}
console.log(`cut ${String(layers)} portrait layers`);
