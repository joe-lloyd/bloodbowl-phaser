import Phaser from "phaser";
import { parseStadiumMeta, type StadiumMeta } from "../../boundary/stadium";
import { gridPointToPixel } from "./GridUtils";
import { activeLayout } from "../variants/activeMatch";
import { animateGround, preloadAtmosphere } from "./venue/atmosphere";
export type {
  DugoutBox,
  DugoutSquares,
  StadiumMeta,
} from "../../boundary/stadium";

const BASE = { name: "base", tint: 0xffffff } as const;
const DISTANCE = "distance";
const DISTANCE_SCALE = 4;

function key(path: string, part: string): string {
  return `stadium:${path}:${part}`;
}

export interface StadiumSource {
  readonly metaPath: string;
  readonly artPath: string;
  readonly sharedTexture?: string;
}

export function preloadStadium(
  scene: Phaser.Scene,
  source: StadiumSource,
  seatLayers: readonly string[]
): StadiumSource {
  const { metaPath, artPath } = source;
  if (source.sharedTexture && scene.textures.exists(source.sharedTexture)) return source;
  preloadAtmosphere(scene);
  scene.load.json(key(metaPath, "meta"), `${metaPath}/meta.json`);
  const { venue } = activeLayout();
  const layers = [BASE.name, ...seatLayers];
  const files = venue === "stadium" || venue === "deathbowl" ? [...layers, DISTANCE] : layers;
  const queue = (path: string) => {
    for (const layer of files) {
      if (!scene.textures.exists(key(path, layer)))
        scene.load.image(key(path, layer), `${path}/${layer}.webp`);
    }
  };
  queue(artPath);
  if (metaPath === artPath) return source;

  const selected = { ...source };
  const failed = (file: Phaser.Loader.File) => {
    if (layers.every((layer) => file.key !== key(artPath, layer))) return;
    scene.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, failed);
    selected.artPath = metaPath;
    queue(metaPath);
  };
  scene.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, failed);
  scene.load.once(Phaser.Loader.Events.COMPLETE, () => {
    scene.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, failed);
  });
  return selected;
}

export interface SeatLayer {
  readonly name: string;
  readonly tint: number;
}

export class Stadium {
  public readonly meta: StadiumMeta;
  private readonly stopMotion: (() => void) | undefined;
  private image: Phaser.GameObjects.Image | null = null;
  private readonly distance?: Phaser.GameObjects.Image;
  private readonly shared: boolean;

  constructor(scene: Phaser.Scene, source: StadiumSource, seats: readonly SeatLayer[]) {
    const { metaPath, artPath: path } = source;
    this.meta = parseStadiumMeta(scene.cache.json.get(key(metaPath, "meta")));
    this.shared = source.sharedTexture !== undefined;
    const texture = source.sharedTexture && scene.textures.exists(source.sharedTexture)
      ? scene.textures.get(source.sharedTexture)
      : this.compose(scene, source, seats);
    if (!texture) return;
    const distance = key(path, DISTANCE);
    if (scene.textures.exists(distance)) {
      this.distance = scene.add.image(this.width / 2, this.height / 2, distance)
        .setScale(DISTANCE_SCALE).setDepth(-1);
    }
    this.image = scene.add.image(0, 0, texture).setOrigin(0).setDepth(0);
    this.stopMotion = animateGround(scene, path, this.meta);
  }

  private compose(scene: Phaser.Scene, source: StadiumSource, seats: readonly SeatLayer[]) {
    const path = source.artPath;
    const layers = [BASE, ...seats]
      .filter(({ name }) => scene.textures.exists(key(path, name)))
      .flatMap(({ name, tint }) => {
        const image = scene.textures.get(key(path, name)).getSourceImage();
        return image instanceof HTMLImageElement ? { image, tint } : [];
      });
    const [first, ...rest] = layers;
    if (!first) return;

    const canvas = flatten([first, ...rest], this.meta);
    const texture = scene.textures.create(
      source.sharedTexture ?? key(path, `match-${Phaser.Math.RND.uuid()}`),
      canvas
    );
    if (!texture) return;
    texture.add("__BASE", 0, 0, 0, canvas.width, canvas.height);
    for (const { name } of [BASE, ...seats])
      if (scene.textures.exists(key(path, name)))
        scene.textures.remove(key(path, name));
    return texture;
  }

  public get dugouts(): StadiumMeta["dugouts"] {
    return this.meta.dugouts;
  }

  public get origin(): { x: number; y: number } {
    const [x, y] = this.meta.sizes.lo.origin;
    return { x, y };
  }

  public get width(): number {
    return this.meta.sizes.lo.width;
  }

  public get height(): number {
    return this.meta.sizes.lo.height;
  }

  public destroy(): void {
    this.stopMotion?.();
    this.distance?.destroy();
    const texture = this.image?.texture;
    this.image?.destroy();
    this.image = null;
    if (!this.shared) texture?.destroy();
  }
}

interface StadiumLayer {
  image: HTMLImageElement;
  tint: number;
}

function flatten(
  layers: [StadiumLayer, ...StadiumLayer[]],
  meta: StadiumMeta
): HTMLCanvasElement {
  const { width, height } = layers[0].image;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No 2D canvas to flatten the stadium on");
  const out = context.createImageData(width, height);
  for (const { image, tint } of layers) {
    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0);
    blendPixels(out.data, context.getImageData(0, 0, width, height).data, tint);
  }
  context.putImageData(out, 0, 0);
  darkenOutsidePitch({ context, width, height, meta });
  return canvas;
}

function darkenOutsidePitch({
  context,
  width,
  height,
  meta,
}: {
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  meta: StadiumMeta;
}): void {
  const { origin } = meta.sizes.lo;
  const layout = activeLayout();
  context.globalCompositeOperation = "source-atop";
  context.fillStyle = "rgba(19,23,31,0.12)";
  context.beginPath();
  context.rect(0, 0, width, height);
  traceGridRect(context, origin, {
    x0: 0,
    y0: 0,
    x1: layout.cols,
    y1: layout.rows,
  });
  for (const { columns, rows } of layout.offPitch) {
    traceGridRect(context, origin, {
      x0: columns.min,
      y0: rows.min,
      x1: columns.max + 1,
      y1: rows.max + 1,
    });
  }
  context.fill("evenodd");
}

function traceGridRect(
  context: CanvasRenderingContext2D,
  origin: readonly [number, number],
  { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number }
): void {
  const points = [
    gridPointToPixel(x1, y0),
    gridPointToPixel(x1, y1),
    gridPointToPixel(x0, y1),
  ];
  const first = gridPointToPixel(x0, y0);
  context.moveTo(origin[0] + first.x, origin[1] + first.y);
  for (const point of points) {
    context.lineTo(origin[0] + point.x, origin[1] + point.y);
  }
  context.closePath();
}

function blendPixels(
  target: Uint8ClampedArray,
  source: Uint8ClampedArray,
  tint: number
): void {
  const red = ((tint >> 16) & 0xff) / 255;
  const green = ((tint >> 8) & 0xff) / 255;
  const blue = (tint & 0xff) / 255;
  const blend = (index: number, channel: number, alpha: number) =>
    (source[index] ?? 0) * channel * alpha + (target[index] ?? 0) * (1 - alpha);
  for (let i = 0; i < target.length; i += 4) {
    const alpha = (source[i + 3] ?? 0) / 255;
    if (alpha === 0) continue;
    target[i] = blend(i, red, alpha);
    target[i + 1] = blend(i + 1, green, alpha);
    target[i + 2] = blend(i + 2, blue, alpha);
    target[i + 3] = 255 * alpha + (target[i + 3] ?? 0) * (1 - alpha);
  }
}
