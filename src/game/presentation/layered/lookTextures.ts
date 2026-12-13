import Phaser from "phaser";
import { pageCanvas } from "./atlasCanvas";
import type { AtlasSheet, LookAtlas } from "./lookAtlas";
import {
  isSmoothArt,
  layeredArt,
  loadLookAtlas,
  lookTextureKey,
  releaseLookAtlas,
  smoothMatchPixels,
  type LookRequest,
  type PlayerLookRequest,
} from "./layeredModels";
import { budgetTextureScale, canvasPixelsPerScreenPixel, lookTextureScale } from "../screenPixels";
import { PHONE_QUERY, matchesMedia } from "../phoneLayout";

interface ScaledLook {
  readonly request: LookRequest;
  readonly scale: number;
}

const TEXTURE_BUDGET = { phone: 384_000_000, other: 768_000_000 } as const;
const CELL_SHARE = 1.3;
const RGBA = 4;

interface BudgetLimits {
  readonly looks: number;
  readonly ceiling: number;
  readonly budget: number;
}

class TextureBudget {
  private readonly pixels: number[] = [];
  private readonly limits: BudgetLimits;
  private settle: (scale: number) => void = () => undefined;
  readonly scale = new Promise<number>((resolve) => {
    this.settle = resolve;
  });

  constructor(limits: BudgetLimits) {
    this.limits = limits;
    if (limits.looks === 0) this.settle(limits.ceiling);
  }

  report(pixels: number): void {
    this.pixels.push(pixels);
    if (this.pixels.length < this.limits.looks) return;
    const bytes = this.pixels.reduce((sum, count) => sum + count, 0) * RGBA * CELL_SHARE;
    this.settle(budgetTextureScale({ ceiling: this.limits.ceiling, bytes, budget: this.limits.budget }));
  }
}

const built = new Map<string, ScaledLook>();
const building: { last: Promise<unknown> } = { last: Promise.resolve() };

function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const next = building.last.then(work, work);
  building.last = next.catch(() => undefined);
  return next;
}
const watched = new WeakSet<Phaser.Renderer.WebGL.WebGLRenderer>();

function releaseCopies(texture: Phaser.Textures.Texture): void {
  for (const source of texture.source) {
    if (source.glTexture) source.glTexture.pixels = null;
    if (!(source.image instanceof HTMLCanvasElement)) continue;
    source.image.width = 1;
    source.image.height = 1;
  }
}

async function rebuild(textures: Phaser.Textures.TextureManager, key: string, look: ScaledLook): Promise<void> {
  const atlas = await loadLookAtlas(look.request);
  const texture = textures.get(key);
  for (const [i, page] of atlas.pages.entries()) {
    const wrapper = texture.source[i]?.glTexture;
    const canvas = pageCanvas(page);
    wrapper?.update(canvas, wrapper.width, wrapper.height, wrapper.flipY, wrapper.wrapS, wrapper.wrapT, wrapper.minFilter, wrapper.magFilter, wrapper.format);
  }
  releaseLookAtlas(look.request);
  releaseCopies(texture);
}

function rebuildOnRestore(scene: Phaser.Scene): void {
  const { renderer, textures } = scene.sys.game;
  if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) || watched.has(renderer)) return;
  watched.add(renderer);
  renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, () => {
    for (const [key, look] of built) {
      if (!textures.exists(key)) continue;
      rebuild(textures, key, look).catch((error: unknown) => {
        console.warn(`Could not rebuild the player look ${key}`, error);
      });
    }
  });
}

function addAtlasTexture(
  textures: Phaser.Textures.TextureManager,
  key: string,
  atlas: LookAtlas<AtlasSheet>
): void {
  const texture = textures.create(key, atlas.pages.map((page) => pageCanvas(page)));
  if (!texture) return;
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
  for (const [name, rect] of Object.entries(atlas.frames)) {
    texture
      .add(name, rect.page, rect.x, rect.y, rect.w, rect.h)
      ?.setTrim(atlas.size, atlas.size, rect.sx, rect.sy, rect.w, rect.h);
  }
}

function lookFileClass() {
  return class LookFile extends Phaser.Loader.File {
    private readonly wanted: PlayerLookRequest;
    private readonly budget: TextureBudget;
    private look: ScaledLook | null = null;
    private atlas: LookAtlas<AtlasSheet> | null = null;

    constructor(
      loader: Phaser.Loader.LoaderPlugin,
      key: string,
      plan: { request: PlayerLookRequest; budget: TextureBudget }
    ) {
      super(loader, { type: "playerLook", key, url: `look:${key}` });
      this.wanted = plan.request;
      this.budget = plan.budget;
    }

    override load(): void {
      this.state = Phaser.Loader.FILE_LOADING;
      this.build()
        .then((atlas) => {
          this.atlas = atlas;
          this.loader.nextFile(this, true);
        })
        .catch((error: unknown) => {
          console.warn(`Could not build the player look ${this.key}`, error);
          this.loader.nextFile(this, false);
        });
    }

    private async build(): Promise<LookAtlas<AtlasSheet>> {
      const smooth = isSmoothArt(this.wanted.model);
      this.budget.report(smooth ? await smoothMatchPixels(this.wanted).catch(() => 0) : 0);
      const scale = smooth ? await this.budget.scale : 1;
      const look = { request: { ...this.wanted, view: { kind: "match", scale } }, scale } as const;
      this.look = look;
      return oneAtATime(() => loadLookAtlas(look.request));
    }

    override onProcess(): void {
      this.state = Phaser.Loader.FILE_PROCESSING;
      const { look } = this;
      if (look && this.atlas && !this.loader.textureManager.exists(this.key)) {
        addAtlasTexture(this.loader.textureManager, this.key, this.atlas);
        built.set(this.key, look);
        releaseCopies(this.loader.textureManager.get(this.key));
      }
      if (look) releaseLookAtlas(look.request);
      this.atlas = null;
      this.onProcessComplete();
    }
  };
}

const lookFileClassCache: { current: ReturnType<typeof lookFileClass> | null } = { current: null };

function lookFile(
  loader: Phaser.Loader.LoaderPlugin,
  key: string,
  plan: { request: PlayerLookRequest; budget: TextureBudget }
): Phaser.Loader.File {
  lookFileClassCache.current ??= lookFileClass();
  return new lookFileClassCache.current(loader, key, plan);
}

function budgetFor(scene: Phaser.Scene, looks: readonly PlayerLookRequest[]): TextureBudget {
  const phone = matchesMedia(PHONE_QUERY);
  const ratio = canvasPixelsPerScreenPixel(scene.scale);
  const density = Math.max(1, ...looks.map((request) => layeredArt(request.model)?.layered.density ?? 1));
  const ceiling = lookTextureScale({ ratio, phone, density });
  return new TextureBudget({ looks: looks.length, ceiling, budget: phone ? TEXTURE_BUDGET.phone : TEXTURE_BUDGET.other });
}

export function preloadLooks(
  scene: Phaser.Scene,
  requests: readonly PlayerLookRequest[]
): ReadonlySet<string> {
  const needed = new Map<string, PlayerLookRequest>();
  rebuildOnRestore(scene);
  for (const request of requests) {
    const key = lookTextureKey(request);
    if (key !== null && !needed.has(key)) needed.set(key, request);
  }
  const missing = [...needed].filter(([key]) => !scene.textures.exists(key));
  const budget = budgetFor(scene, missing.map(([, request]) => request));
  for (const [key, request] of missing) scene.load.addFile(lookFile(scene.load, key, { request, budget }));
  return new Set(needed.keys());
}
