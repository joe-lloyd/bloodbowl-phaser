import Phaser from "phaser";
import { fetchLayer, SMOOTH, type LayerData, type LayeredModel } from "../../../boundary/layeredArt";
import { paintInWorker } from "../../../boundary/matchPainterPool";
import { prefersReducedMotion } from "../motion";
import { matchesMedia, PHONE_QUERY } from "../phoneLayout";
import { redrawPausedPitch } from "../renderOnChange";
import { budgetTextureScale, canvasPixelsPerScreenPixel, lookTextureScale } from "../screenPixels";
import {
  layeredArt,
  loadLookAtlas,
  lookTextureKey,
  matchBodyUrl,
  matchFrameNames,
  releaseLookAtlas,
  type PlayerLookRequest,
} from "./layeredModels";
import type { AtlasRect } from "./lookAtlas";
import { buildMatchAtlas } from "./matchAtlas";
import { standFrameFor, STAND_LAYER } from "./standFrames";
import { showPages, uploadPages, type ShownFrame } from "./texturePages";
import { loadWork } from "../workFile";

export type Arrival = "stream" | "wait";

interface WantedLook {
  readonly key: string;
  readonly request: PlayerLookRequest;
  readonly art: LayeredModel;
  readonly stand: Promise<LayerData | null>;
}

interface Filling {
  readonly game: Phaser.Game;
  readonly look: WantedLook;
  readonly scale: number;
  readonly turn: () => Promise<void>;
}

const TEXTURE_BUDGET = { phone: 384_000_000, other: 768_000_000 } as const;
const CELL_SHARE = 1.3;
const RGBA = 4;
const TRIES = 3;
const RETRY_MS = 4000;

interface Shown {
  readonly looks: Map<string, Omit<Filling, "turn">>;
  resets: number;
}

const GRAPHICS_RESET = new Error("The graphics card was reset while the art was on its way");
const shownIn = new WeakMap<Phaser.Game, Shown>();
const gone = new WeakMap<Phaser.Game, AbortController>();
const uploads: { last: Promise<unknown> } = { last: Promise.resolve() };

function leavingSignal(game: Phaser.Game): AbortSignal {
  const known = gone.get(game);
  if (known) return known.signal;
  const leaving = new AbortController();
  gone.set(game, leaving);
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    leaving.abort();
  });
  return leaving.signal;
}

function webgl(game: Phaser.Game): Phaser.Renderer.WebGL.WebGLRenderer {
  if (game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) return game.renderer;
  throw new Error("Player art needs WebGL");
}

function shownLooks(game: Phaser.Game): Shown {
  const known = shownIn.get(game);
  if (known) return known;
  const shown: Shown = { looks: new Map(), resets: 0 };
  shownIn.set(game, shown);
  webgl(game).on(Phaser.Renderer.Events.RESTORE_WEBGL, () => {
    shown.resets += 1;
    for (const { look, scale } of shown.looks.values()) {
      if (!game.textures.exists(look.key)) continue;
      const refill = () => {
        fillWithRetries({ game, look, scale, turn: frameTurn(game) });
      };
      showStand(game, look, scale).then(refill, refill);
    }
  });
  return shown;
}

function frameTurn(game: Phaser.Game): () => Promise<void> {
  const signal = leavingSignal(game);
  return () =>
    new Promise((resolve, reject) => {
      requestAnimationFrame(() => {
        if (signal.aborted) reject(new Error("The match ended before its art arrived"));
        else resolve();
      });
    });
}

const atOnce = () => Promise.resolve();

interface Painted {
  readonly size: number;
  readonly pages: readonly { width: number; height: number; pixels: Uint8Array }[];
  readonly frames: readonly ShownFrame[];
}

async function paintSmooth({ game, look, scale }: Filling): Promise<Painted> {
  const { request, art } = look;
  const { size, pages, names, rects } = await paintInWorker(
    { body: matchBodyUrl(request), moves: !prefersReducedMotion(), size: art.frame, scale, colors: { ...request.colors } },
    leavingSignal(game)
  );
  const frames = names.map((name, i) => {
    const [page = 0, x = 0, y = 0, w = 0, h = 0, sx = 0, sy = 0] = rects.subarray(i * 7, i * 7 + 7);
    return { name, rect: { page, x, y, w, h, sx, sy } };
  });
  return { size, pages, frames };
}

async function paintClassic({ look }: Filling): Promise<Painted> {
  const { size, pages, frames } = await loadLookAtlas(look.request);
  releaseLookAtlas(look.request);
  return {
    size,
    pages: pages.map(({ width, height, pixels }) => ({ width, height, pixels: new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength) })),
    frames: Object.entries(frames).map(([name, rect]) => ({ name, rect })),
  };
}

function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const next = uploads.last.then(work, work);
  uploads.last = next.catch(() => undefined);
  return next;
}

async function fill(filling: Filling): Promise<void> {
  const { game, look, scale, turn } = filling;
  const shown = shownLooks(game);
  shown.looks.set(look.key, { game, look, scale });
  const painted = await (look.art.layered.palette === SMOOTH ? paintSmooth(filling) : paintClassic(filling));
  await oneAtATime(async () => {
    const { resets } = shown;
    const pages = await uploadPages(webgl(game), painted.pages, async () => {
      await turn();
      if (shown.resets !== resets) throw GRAPHICS_RESET;
    });
    showPages(game.textures, look.key, { size: painted.size, pages, frames: painted.frames });
  });
  redrawPausedPitch(game);
}

function fillWithRetries(filling: Filling, triesLeft = TRIES): void {
  const signal = leavingSignal(filling.game);
  fill(filling).catch((error: unknown) => {
    if (signal.aborted || error === GRAPHICS_RESET) return;
    console.warn(`Could not build the player look ${filling.look.key}`, error);
    if (triesLeft > 1) setTimeout(() => {
      if (!signal.aborted) fillWithRetries(filling, triesLeft - 1);
    }, RETRY_MS);
  });
}

async function showStand(game: Phaser.Game, look: WantedLook, scale: number): Promise<boolean> {
  const stand = await look.stand;
  const fallFrames = look.art.animations["fall"] ?? 0;
  if (!stand?.palette || fallFrames === 0) return false;
  const { size, pages, frames } = buildMatchAtlas({
    layer: stand, palette: stand.palette, size: look.art.frame, colors: look.request.colors, scale,
  });
  const rects = new Map<string, AtlasRect>(Object.entries(frames));
  const shown = matchFrameNames(look.art).flatMap((name) => {
    const rect = rects.get(standFrameFor(name, fallFrames));
    return rect ? { name, rect } : [];
  });
  showPages(game.textures, look.key, { size, pages: await uploadPages(webgl(game), pages, atOnce), frames: shown });
  return true;
}

async function scaleFor(scene: Phaser.Scene, looks: readonly WantedLook[]): Promise<number> {
  const phone = matchesMedia(PHONE_QUERY);
  const ratio = canvasPixelsPerScreenPixel(scene.scale);
  const density = Math.max(1, ...looks.map(({ art }) => art.layered.density));
  const ceiling = lookTextureScale({ ratio, phone, density });
  const stands = await Promise.all(looks.map(({ stand }) => stand));
  const bytes = stands.reduce((sum, stand) => sum + (stand?.matchPixels ?? 0), 0) * RGBA * CELL_SHARE;
  return budgetTextureScale({ ceiling, bytes, budget: phone ? TEXTURE_BUDGET.phone : TEXTURE_BUDGET.other });
}

function wantedLook(request: PlayerLookRequest): WantedLook | null {
  const art = layeredArt(request.model);
  const key = lookTextureKey(request);
  if (!art || key === null) return null;
  const smooth = art.layered.palette === SMOOTH;
  const stand = smooth ? fetchLayer(`${matchBodyUrl(request)}/${STAND_LAYER}`).catch(() => null) : Promise.resolve(null);
  return { key, request, art, stand };
}

export function preloadLooks(
  scene: Phaser.Scene,
  requests: readonly PlayerLookRequest[],
  arrival: Arrival
): ReadonlySet<string> {
  const { game } = scene;
  const needed = new Map(requests.map((request) => [lookTextureKey(request), request] as const));
  needed.delete(null);
  const missing = [...needed]
    .filter(([key]) => key !== null && !scene.textures.exists(key))
    .map(([, request]) => wantedLook(request))
    .filter((look) => look !== null);
  const scale = scaleFor(scene, missing);
  const streaming: Filling[] = [];
  for (const look of missing) {
    loadWork(scene.load, look.key, async () => {
      const smooth = look.art.layered.palette === SMOOTH;
      const later: Filling = { game, look, scale: smooth ? await scale : 1, turn: frameTurn(game) };
      const standing = await showStand(game, look, later.scale);
      if (standing && arrival === "stream") streaming.push(later);
      else await fill({ ...later, turn: atOnce });
    });
  }
  scene.load.once(Phaser.Loader.Events.COMPLETE, () => {
    for (const filling of streaming) fillWithRetries(filling);
  });
  return new Set([...needed.keys()].filter((key) => key !== null));
}
