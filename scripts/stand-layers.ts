import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
// oxlint-disable-next-line n-js/no-unsupported-features/node-builtins -- zstd is experimental before Node 23.8; installs and CI run Node 22.15+, which has it
import { zstdDecompress } from "node:zlib";
import type { Logger, Plugin } from "vite";
import { LAYER_FILE, readLayerBlob } from "../src/boundary/layeredArt";
import { STAND_LAYER, standFrames } from "../src/game/presentation/layered/standFrames";
import { cutLayer, packLayerOffThread, readLayerIndex } from "./sprites/spriteFiles";

const SPRITES = "sprites/bloodbowl";
const BASE = `base${LAYER_FILE}`;
const LANES = 4;
const PACK_LEVEL = 9;
const KEPT_LAYERS = "node_modules/.cache/stand-layers";
const MAKERS = [
  "scripts/stand-layers.ts",
  "scripts/sprites/spriteFiles.ts",
  "src/boundary/layeredArt.ts",
  "src/game/presentation/layered/standFrames.ts",
];
const STAND_URL = new RegExp(String.raw`^/${SPRITES}/([\w-]+)/layered/([\w-]+)/${STAND_LAYER}\.layer$`);
const unpack = promisify(zstdDecompress);

async function standLayer(body: string): Promise<Buffer | null> {
  const packed = await readFile(path.join(body, BASE));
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
  return lists.flat().filter((body) => existsSync(path.join(body, BASE)));
}

async function makersText(): Promise<string> {
  const sources = await Promise.all(MAKERS.map((file) => readFile(file, "utf8")));
  return sources.join("\n").replaceAll("\r\n", "\n");
}

async function keptNameOf(body: string, makers: string): Promise<string> {
  const hash = createHash("sha256").update(makers).update(await readFile(path.join(body, BASE)));
  const dodge = path.join(body, "dodge.layer");
  if (existsSync(dodge)) hash.update("dodge").update(await readFile(dodge));
  return `${hash.digest("hex")}${LAYER_FILE}`;
}

async function keep(file: string, body: string): Promise<void> {
  const unfinished = `${file}.${randomUUID()}`;
  const stand = await standLayer(body);
  await writeFile(unfinished, stand ?? "");
  await rename(unfinished, file);
}

async function dropUnused(kept: string, used: ReadonlySet<string>): Promise<void> {
  const names = await readdir(kept);
  const old = names.filter((name) => name.endsWith(LAYER_FILE) && !used.has(name));
  await Promise.all(old.map((name) => rm(path.join(kept, name), { force: true })));
}

interface StandLayerRun {
  bodies: number;
  made: number;
}

export async function writeStandLayers(root: string, kept = KEPT_LAYERS): Promise<StandLayerRun> {
  await mkdir(kept, { recursive: true });
  const makers = await makersText();
  const queue = await bodiesUnder(path.join(root, SPRITES));
  const run = { bodies: queue.length, made: 0 };
  const used = new Set<string>();
  const lane = async () => {
    for (let body = queue.pop(); body !== undefined; body = queue.pop()) {
      const name = await keptNameOf(body, makers);
      const file = path.join(kept, name);
      used.add(name);
      if (!existsSync(file)) {
        await keep(file, body);
        run.made++;
      }
      const { size } = await stat(file);
      if (size > 0) await copyFile(file, path.join(body, `${STAND_LAYER}.layer`));
    }
  };
  await Promise.all(Array.from({ length: LANES }, lane));
  await dropUnused(kept, used);
  return run;
}

export function standLayers(): Plugin {
  let outDir = "dist";
  let publicDir = "public";
  let logger: Logger | undefined;
  return {
    name: "stand-layers",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      publicDir = config.publicDir;
      logger = config.logger;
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
      async handler() {
        const { bodies, made } = await writeStandLayers(outDir);
        logger?.info(`stand layers: made ${String(made)}, reused ${String(bodies - made)}`);
      },
    },
  };
}
