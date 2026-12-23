import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
// oxlint-disable-next-line n-js/no-unsupported-features/node-builtins -- zstd is experimental before Node 23.8; installs and CI run Node 22.15+, which has it
import { zstdDecompress } from "node:zlib";
import type { Plugin } from "vite";
import { readLayerBlob } from "../src/boundary/layeredArt";
import { STAND_LAYER, standFrames } from "../src/game/presentation/layered/standFrames";
import { cutLayer, packLayerOffThread, readLayerIndex } from "./sprites/spriteFiles";

const SPRITES = "sprites/bloodbowl";
const LANES = 4;
const PACK_LEVEL = 9;
const STAND_URL = new RegExp(String.raw`^/${SPRITES}/([\w-]+)/layered/([\w-]+)/${STAND_LAYER}\.layer$`);
const unpack = promisify(zstdDecompress);

async function standLayer(body: string): Promise<Buffer | null> {
  const packed = await readFile(path.join(body, "base.layer"));
  const layer = readLayerBlob(await unpack(packed), body);
  const { palette } = layer;
  if (!palette) return null;
  const fallFrames = Object.keys(layer.frames).filter((name) => name.startsWith("fall/s/")).length;
  const dodge = existsSync(path.join(body, "dodge.layer")) ? readLayerIndex(path.join(body, "dodge")).pixels : 0;
  return packLayerOffThread({ ...cutLayer(layer, standFrames(fallFrames)), palette, matchPixels: layer.pixels + dodge }, PACK_LEVEL);
}

async function bodiesUnder(root: string): Promise<string[]> {
  if (!existsSync(root)) return [];
  const models = await readdir(root);
  const lists = await Promise.all(
    models.map(async (model) => {
      const layered = path.join(root, model, "layered");
      const bodies = existsSync(layered) ? await readdir(layered) : [];
      return bodies.map((body) => path.join(layered, body));
    })
  );
  return lists.flat().filter((body) => existsSync(path.join(body, "base.layer")));
}

async function writeStandLayers(root: string): Promise<void> {
  const queue = await bodiesUnder(path.join(root, SPRITES));
  const lane = async () => {
    for (let body = queue.pop(); body !== undefined; body = queue.pop()) {
      const stand = await standLayer(body);
      if (stand) await writeFile(path.join(body, `${STAND_LAYER}.layer`), stand);
    }
  };
  await Promise.all(Array.from({ length: LANES }, lane));
}

export function standLayers(): Plugin {
  let outDir = "dist";
  let publicDir = "public";
  return {
    name: "stand-layers",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      publicDir = config.publicDir;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const [, model, body] = STAND_URL.exec(request.url ?? "") ?? [];
        if (model === undefined || body === undefined) {
          next();
          return;
        }
        standLayer(path.join(publicDir, SPRITES, model, "layered", body)).then((stand) => {
          response.statusCode = stand ? 200 : 404;
          response.end(stand);
        }, next);
      });
    },
    closeBundle: {
      sequential: true,
      order: "pre",
      handler: () => writeStandLayers(outDir),
    },
  };
}
