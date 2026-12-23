import Phaser from "phaser";
import { parseStadiumMeta, type StadiumMeta } from "../../boundary/stadium";
import { stadiumPicture } from "../../boundary/stadiumPictures";
import { loadWork } from "../presentation/workFile";
import { gridPointToPixel } from "./GridUtils";
import { activeLayout } from "../variants/activeMatch";
import { animateGround, preloadAtmosphere } from "./venue/atmosphere";
export type {
  DugoutBox,
  DugoutSquares,
  StadiumMeta,
} from "../../boundary/stadium";

const PAINTED = "painted-stadium";
const DISTANCE = "distance";
const DISTANCE_SCALE = 4;

function key(path: string, part: string): string {
  return `stadium:${path}:${part}`;
}

export interface SeatLayer {
  readonly name: string;
  readonly tint: number;
}

export interface StadiumSource {
  readonly metaPath: string;
  readonly artPath: string;
  readonly sharedTexture?: string;
}

interface SquareBlock {
  readonly columns: { readonly min: number; readonly max: number };
  readonly rows: { readonly min: number; readonly max: number };
}

function cornersOf({ columns, rows }: SquareBlock): [number, number][] {
  const [left, right, top, bottom] = [columns.min, columns.max + 1, rows.min, rows.max + 1];
  const corners = [[left, top], [right, top], [right, bottom], [left, bottom]] as const;
  return corners.map(([gx, gy]) => {
    const { x, y } = gridPointToPixel(gx, gy);
    return [x, y];
  });
}

function pitchOutline(): [number, number][][] {
  const layout = activeLayout();
  const pitch = { columns: { min: 0, max: layout.cols - 1 }, rows: { min: 0, max: layout.rows - 1 } };
  return [pitch, ...layout.offPitch].map((block) => cornersOf(block));
}

export function preloadStadium(scene: Phaser.Scene, source: StadiumSource, seats: readonly SeatLayer[]): StadiumSource {
  const { metaPath, artPath } = source;
  if (source.sharedTexture && scene.textures.exists(source.sharedTexture)) return source;
  preloadAtmosphere(scene);
  scene.load.json(key(metaPath, "meta"), `${metaPath}/meta.json`);
  const { venue } = activeLayout();
  if ((venue === "stadium" || venue === "deathbowl") && !scene.textures.exists(key(artPath, DISTANCE)))
    scene.load.image(key(artPath, DISTANCE), `${artPath}/${DISTANCE}.webp`);
  const selected = { ...source };
  loadWork(scene.load, key(artPath, PAINTED), async () => {
    const { folder, picture } = await stadiumPicture({
      folders: [...new Set([artPath, metaPath])],
      metaFolder: metaPath,
      seats: seats.map(({ name, tint }) => ({ name, tint })),
      pitch: pitchOutline(),
    });
    selected.artPath = folder;
    scene.cache.obj.add(PAINTED, picture);
  });
  return selected;
}

function isPicture(value: unknown): value is ImageBitmap | HTMLCanvasElement {
  return typeof value === "object" && value !== null && "width" in value && "height" in value;
}

export class Stadium {
  public readonly meta: StadiumMeta;
  private readonly stopMotion: (() => void) | undefined;
  private image: Phaser.GameObjects.Image | null = null;
  private readonly distance?: Phaser.GameObjects.Image;
  private readonly shared: boolean;

  constructor(scene: Phaser.Scene, source: StadiumSource) {
    const { metaPath, artPath: path } = source;
    this.meta = parseStadiumMeta(scene.cache.json.get(key(metaPath, "meta")));
    this.shared = source.sharedTexture !== undefined;
    const texture = source.sharedTexture && scene.textures.exists(source.sharedTexture)
      ? scene.textures.get(source.sharedTexture)
      : this.painted(scene, source);
    if (!texture) return;
    const distance = key(path, DISTANCE);
    if (scene.textures.exists(distance)) {
      this.distance = scene.add.image(this.width / 2, this.height / 2, distance)
        .setScale(DISTANCE_SCALE).setDepth(-1);
    }
    this.image = scene.add.image(0, 0, texture).setOrigin(0).setDepth(0);
    this.stopMotion = animateGround(scene, path, this.meta);
  }

  private painted(scene: Phaser.Scene, source: StadiumSource) {
    const picture: unknown = scene.cache.obj.get(PAINTED);
    scene.cache.obj.remove(PAINTED);
    const { renderer } = scene.game;
    if (!isPicture(picture) || !("gl" in renderer)) return;
    const { gl } = renderer;
    const { width, height } = picture;
    const page = renderer.createTexture2D(
      0, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.RGBA, picture, width, height, true, false, false
    );
    const texture = scene.textures.create(
      source.sharedTexture ?? key(source.artPath, `match-${Phaser.Math.RND.uuid()}`), page, width, height
    );
    texture?.add("__BASE", 0, 0, 0, width, height);
    return texture ?? undefined;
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
