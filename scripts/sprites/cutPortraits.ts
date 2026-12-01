import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decompress } from "fzstd";
import { LAYER_FILE, readLayerBlob } from "../../src/boundary/layeredArt";
import { packLayer, portraitOf, readLayerFiles, sameLayer } from "./spriteFiles";

const SPRITES = fileURLToPath(new URL("../../public/sprites/bloodbowl", import.meta.url));
const PORTRAIT = "portrait";

function cutBody(body: string): number {
  let written = 0;
  for (const file of readdirSync(body)) {
    if (!file.endsWith(LAYER_FILE)) continue;
    const base = path.join(body, file.slice(0, -LAYER_FILE.length));
    const small = portraitOf(readLayerFiles(base));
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
console.log(`cut ${String(layers)} portrait layers`);
