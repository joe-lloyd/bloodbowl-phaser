import { execFileSync, fork } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { decompress } from "fzstd";
import {
  classicPalette,
  DODGE_CLIPS,
  PUSH_CLIPS,
  LAYER_FILE,
  parseLayeredModels,
  portraitFrames,
  readLayerBlob,
  type FrameRect,
  type LayerData,
  type LayeredModel,
} from "../../src/boundary/layeredArt";
import { byCodeUnit } from "../../src/game/core/order";
import manifest from "../../src/game/presentation/spriteManifest.json";
import { packLayerOffThread, portraitOf, sameLayer } from "./spriteFiles";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SPRITES = path.join(ROOT, "public/sprites/bloodbowl");
const LAYERED_DIR = "layered";
const SHADE = "~shade";
const PORTRAIT = "portrait";
const MOTION = "motion";
const HERO = "hero";
const HERO_MOTION = "hero-motion";
const STILL = [0];
const PACK_SLACK = 1.01;
const REPACK_LANES = 4;
const PORTRAIT_BUDGET = 150_000;
const HOVER_BUDGETS = { [MOTION]: 3_000_000, [HERO_MOTION]: 8_500_000 };
const REINSTALL = "Re-install the model with scripts/sprites/factory/install_layered.py.";

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly count: Uint8Array;
}

interface Packed {
  readonly file: string;
  readonly bytes: Buffer;
  readonly layer: LayerData;
}

function load(file: string): Packed {
  const bytes = readFileSync(file);
  return { file, bytes, layer: readLayerBlob(decompress(bytes), file) };
}

function eachPixel(rect: FrameRect, box: Box, visit: (source: number, cell: number) => void): void {
  const [x, y, w, h, offset] = rect;
  for (let row = 0; row < h; row++) {
    const source = offset + row * w;
    const cell = (y + row - box.y) * box.width + x - box.x;
    for (let i = 0; i < w; i++) visit(source + i, cell + i);
  }
}

function frameBoxes(layers: readonly LayerData[]): Map<string, Box> {
  const bounds = new Map<string, readonly [number, number, number, number]>();
  for (const layer of layers) {
    for (const [name, [x, y, w, h]] of Object.entries(layer.frames)) {
      const [x0, y0, x1, y1] = bounds.get(name) ?? [x, y, x + w, y + h];
      bounds.set(name, [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + w), Math.max(y1, y + h)]);
    }
  }
  return new Map(
    [...bounds].map(([name, [x0, y0, x1, y1]]) => [
      name,
      { x: x0, y: y0, width: x1 - x0, count: new Uint8Array((x1 - x0) * (y1 - y0)) },
    ])
  );
}

function boxFor(boxes: ReadonlyMap<string, Box>, name: string): Box {
  const box = boxes.get(name);
  if (!box) throw new Error(`No coverage for frame ${name}`);
  return box;
}

function coverage(layers: readonly LayerData[]): ReadonlyMap<string, Box> {
  const boxes = frameBoxes(layers);
  for (const layer of layers) {
    for (const [name, rect] of Object.entries(layer.frames)) {
      const { count } = boxFor(boxes, name);
      eachPixel(rect, boxFor(boxes, name), (source, cell) => {
        if (layer.planes[source] && (count[cell] ?? 0) < 2) count[cell] = (count[cell] ?? 0) + 1;
      });
    }
  }
  return boxes;
}

function needlessDepth(layer: LayerData, boxes: ReadonlyMap<string, Box>): number {
  const depth = 2 * layer.pixels;
  let found = 0;
  for (const [name, rect] of Object.entries(layer.frames)) {
    const { count } = boxFor(boxes, name);
    eachPixel(rect, boxFor(boxes, name), (source, cell) => {
      const overlapped = Boolean(layer.planes[source]) && (count[cell] ?? 0) > 1;
      if (!overlapped && layer.planes[depth + source] !== 0) found++;
    });
  }
  return found;
}

async function overpacked({ file, bytes, layer }: Packed): Promise<string[]> {
  const packed = await packLayerOffThread(layer);
  const best = packed.length;
  if (bytes.length <= best * PACK_SLACK) return [];
  return [`${file}: ${String(bytes.length)} bytes, packs to ${String(best)}. ${REINSTALL}`];
}

function repackLane(queue: string[], found: readonly string[]): Promise<readonly string[]> {
  const file = queue.shift();
  if (file === undefined) return Promise.resolve(found);
  return overpacked(load(file)).then((problems) => repackLane(queue, [...found, ...problems]));
}

async function repackAll(files: readonly string[]): Promise<string[]> {
  const queue = [...files];
  const lanes = await Promise.all(Array.from({ length: REPACK_LANES }, () => repackLane(queue, [])));
  return lanes.flat().sort(byCodeUnit);
}

function smoothPixels({ file, layer }: Packed, colours = layer.palette?.colors.length): string[] {
  if (colours === undefined) return [`${file}: smooth art without a palette. ${REINSTALL}`];
  let bad = 0;
  for (let i = 0; i < layer.pixels; i++) {
    const value = layer.planes[i] ?? 0;
    if ((value === 0) !== (layer.planes[layer.pixels + i] === 0) || value > colours) bad++;
  }
  return bad > 0 ? [`${file}: ${String(bad)} pixels with a colour and no alpha, alpha and no colour, or no palette entry`] : [];
}

function samePortrait(portrait: Packed, source: Packed, samples: readonly number[]): string[] {
  const same = sameLayer(portraitOf(source.layer, samples), portrait.layer) && JSON.stringify(portrait.layer.palette) === JSON.stringify(source.layer.palette);
  return same ? [] : [`${portrait.file}: not the idle/se and idle/e frames of ${source.file}. ${REINSTALL}`];
}

const STUNTS = { kick: 7, loop: 32, plant: 8 };
const stunts = Object.entries(STUNTS).map(([clip, count]) => {
  const list = `rust/data/${clip}s.txt`;
  const bodies = readFileSync(path.join(ROOT, list), "utf8").trim().split("\n").flatMap((line) => {
    const [model, ...names] = line.split(" ");
    return names.map((body) => path.join(model ?? "", "layered", body));
  });
  return { clips: { [clip]: count }, file: `${clip}${LAYER_FILE}`, list, bodies: new Set(bodies) };
});

function checkStunt(dir: string, base: LayerData, stunt: (typeof stunts)[number]): string[] {
  const file = path.join(dir, stunt.file);
  const isListed = stunt.bodies.has(path.relative(SPRITES, dir));
  if (existsSync(file) !== isListed) return [`${file}: ${isListed ? "missing, but listed" : "not listed"} in ${stunt.list}`];
  return isListed ? checkMoves(file, stunt.clips, base) : [];
}

const holdsItsSize = (file: string) => (readFileSync(file)[4] ?? 0) >> 5 > 0;

function checkMoves(file: string, clips: Record<string, number>, base: LayerData): string[] {
  if (!holdsItsSize(file)) return [`${file}: packed without its size, so the game cannot unpack it`];
  const packed = load(file);
  const names = Object.entries(clips).flatMap(([clip, count]) =>
    manifest.directions.flatMap((facing) => Array.from({ length: count }, (_, i) => `${clip}/${facing}/${String(i)}`))
  );
  const frames = packed.layer.frames;
  if (Object.keys(frames).length !== names.length || names.some((name) => !frames[name])) {
    return [`${packed.file}: expected all ${Object.keys(clips).join(", ")} frames in each facing`];
  }
  return smoothPixels(packed, base.palette?.colors.length);
}

function checkSmoothBody(dir: string, idle: number): string[] {
  const base = load(path.join(dir, `base${LAYER_FILE}`));
  const still = load(path.join(dir, PORTRAIT, `base${LAYER_FILE}`));
  const motion = load(path.join(dir, PORTRAIT, `${MOTION}${LAYER_FILE}`));
  const depth = needlessDepth(base.layer, coverage([base.layer]));
  const hero = load(path.join(dir, PORTRAIT, `${HERO}${LAYER_FILE}`));
  const heroMotion = load(path.join(dir, PORTRAIT, `${HERO_MOTION}${LAYER_FILE}`));
  const heroFrames = Array.from({ length: idle }, (_, i) => `idle/se/${String(i)}`).sort(byCodeUnit);
  const heroNames = Object.keys(heroMotion.layer.frames).sort(byCodeUnit);
  return [
    ...smoothPixels(base),
    ...checkMoves(path.join(dir, `dodge${LAYER_FILE}`), { ...DODGE_CLIPS, ...PUSH_CLIPS }, base.layer),
    ...stunts.flatMap((stunt) => checkStunt(dir, base.layer, stunt)),
    ...smoothPixels(heroMotion),
    ...(heroNames.join(",") === heroFrames.join(",") ? [] : [`${heroMotion.file}: not every idle/se frame. ${REINSTALL}`]),
    ...samePortrait(hero, heroMotion, STILL),
    ...(depth > 0 ? [`${base.file}: ${String(depth)} pixels keep depth no other layer overlaps. ${REINSTALL}`] : []),
    ...samePortrait(still, base, STILL),
    ...samePortrait(motion, base, Array.from({ length: idle }, (_, i) => i)),
  ];
}

function checkBody(dir: string, layers: readonly string[], samples: readonly number[]): string[] {
  const full = layers.map((name) => load(path.join(dir, `${name}${LAYER_FILE}`)));
  const portraits = layers.map((name) => load(path.join(dir, PORTRAIT, `${name}${LAYER_FILE}`)));
  const drawn = full.filter(({ file }) => !file.includes(SHADE));
  const boxes = coverage(drawn.map(({ layer }) => layer));
  const problems = drawn
    .map(({ file, layer }) => ({ file, needless: needlessDepth(layer, boxes) }))
    .filter(({ needless }) => needless > 0)
    .map(({ file, needless }) => `${file}: ${String(needless)} pixels keep depth no other layer overlaps. ${REINSTALL}`);
  for (const [at, portrait] of portraits.entries()) {
    const source = full[at];
    if (source && !sameLayer(portraitOf(source.layer, samples), portrait.layer)) {
      problems.push(`${portrait.file}: not the idle/se and idle/e frames of ${source.file}. ${REINSTALL}`);
    }
  }
  return problems;
}

function heaviestPortrait(portraits: string, layers: readonly string[], art: LayeredModel): number {
  const bytes = (layer: string) => (layers.includes(layer) ? statSync(path.join(portraits, `${layer}${LAYER_FILE}`)).size : 0);
  const heaviest = art.layered.options.slice(1).map(([name, , values]) =>
    Math.max(0, ...values.map(([value]) => bytes(`${name}.${value}`) + bytes(`${name}.${value}${SHADE}`)))
  );
  return heaviest.reduce((sum, option) => sum + option, bytes("base"));
}

function overBudget(dir: string, art: LayeredModel): string[] {
  const hovers = classicPalette(art) === null ? Object.entries(HOVER_BUDGETS) : [];
  return Object.entries(art.layered.bodies).flatMap(([body, layers]) => {
    const portraits = path.join(dir, body, PORTRAIT);
    const downloads = [
      { name: "heaviest look", bytes: heaviestPortrait(portraits, layers, art), budget: PORTRAIT_BUDGET },
      ...hovers.map(([name, budget]) => ({ name, bytes: statSync(path.join(portraits, `${name}${LAYER_FILE}`)).size, budget })),
    ];
    return downloads
      .filter(({ bytes, budget }) => bytes > budget)
      .map(({ name, bytes, budget }) => `${portraits}: ${name} is ${String(bytes)} bytes, over the budget of ${String(budget)}`);
  });
}

function expectedFiles(art: LayeredModel): Set<string> {
  const smooth = classicPalette(art) === null;
  return new Set(
    Object.entries(art.layered.bodies).flatMap(([body, layers]) => [
      ...layers.flatMap((layer) => [`${body}/${layer}${LAYER_FILE}`, `${body}/${PORTRAIT}/${layer}${LAYER_FILE}`]),
      ...(smooth ? [`${body}/dodge${LAYER_FILE}`, ...[MOTION, HERO, HERO_MOTION].map((file) => `${body}/${PORTRAIT}/${file}${LAYER_FILE}`)] : []),
    ])
  );
}

function filesOnDisk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"));
}

const isStunt = (file: string) => stunts.some((stunt) => file.endsWith(`/${stunt.file}`));

function checkFiles(dir: string, art: LayeredModel | undefined): string[] {
  const expected = art ? expectedFiles(art) : new Set<string>();
  const found = new Set(filesOnDisk(dir));
  const stray = [...found].filter((file) => !expected.has(file) && !isStunt(file)).map((file) => `${dir}/${file}: not a layer the manifest lists`);
  const missing = [...expected].filter((file) => !found.has(file)).map((file) => `${dir}/${file}: missing`);
  return [...stray, ...missing];
}

function checkArt(dir: string, art: LayeredModel): string[] {
  if (classicPalette(art) === null) {
    return Object.keys(art.layered.bodies).flatMap((body) => checkSmoothBody(path.join(dir, body), art.animations["idle"] ?? 0));
  }
  const samples = portraitFrames(art);
  return Object.entries(art.layered.bodies).flatMap(([body, layers]) => checkBody(path.join(dir, body), layers, samples));
}

function checkModel(model: string, art: LayeredModel | undefined): string[] {
  const dir = path.join(SPRITES, model, LAYERED_DIR);
  const fileProblems = checkFiles(dir, art);
  if (fileProblems.length > 0 || !art) return fileProblems;
  try {
    return [...overBudget(dir, art), ...checkArt(dir, art)];
  } catch (error) {
    return [`${model}: ${error instanceof Error ? error.message : String(error)}`];
  }
}

function changedLayers(since: string): string[] {
  const changed = execFileSync("git", ["diff", "--name-only", "--no-renames", "--diff-filter=AM", since, "--", SPRITES], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return changed
    .split("\n")
    .filter((file) => file.endsWith(LAYER_FILE))
    .map((file) => path.join(ROOT, file));
}

function passesInOwnProcess(models: readonly string[]): Promise<boolean> {
  return new Promise((resolve) => {
    fork(fileURLToPath(import.meta.url), models).once("exit", (code) => {
      resolve(code === 0);
    });
  });
}

async function everyModelPasses(models: readonly string[]): Promise<boolean> {
  const count = Math.min(availableParallelism(), models.length);
  const lanes = Array.from({ length: count }, (_, lane) => models.filter((_model, at) => at % count === lane));
  const passes = await Promise.all(lanes.map((lane) => passesInOwnProcess(lane)));
  return passes.every(Boolean);
}

const { values, positionals } = parseArgs({
  options: { "repack-since": { type: "string" }, letters: { type: "string", default: "a-z" } },
  allowPositionals: true,
});
const wanted = new RegExp(`^[${values.letters}]`);
const layered = parseLayeredModels(manifest);
const onDisk = readdirSync(SPRITES).filter((model) => existsSync(path.join(SPRITES, model, LAYERED_DIR)));
const everyModel = [...new Set([...layered.keys(), ...onDisk])].sort(byCodeUnit);
const models = positionals.length > 0 ? positionals : everyModel.filter((model) => wanted.test(model));
const lanesPass = positionals.length > 0 || (await everyModelPasses(models));
const repack = values["repack-since"] ? changedLayers(values["repack-since"]).filter((file) => wanted.test(path.relative(SPRITES, file))) : [];
const problems = [
  ...everyModel.filter((model) => !/^[a-z]/.test(model)).map((model) => `${model}: start the name with a lowercase letter, or no part of the check takes it`),
  ...positionals.flatMap((model) => checkModel(model, layered.get(model))),
  ...(await repackAll(repack)),
];
for (const problem of problems) console.error(problem);
const clean = lanesPass && problems.length === 0;
console.log(
  `checked ${String(models.length)} layered models and repacked ${String(repack.length)} changed layers: ${clean ? "no problems" : "problems listed above"}`
);
process.exitCode = clean ? 0 : 1;
