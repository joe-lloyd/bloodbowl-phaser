import manifest from "../spriteManifest.json";
import {
  fetchLayer,
  fetchPackedLayer,
  packedLayerPixels,
  parseLayeredModels,
  portraitFrames,
  SMOOTH,
  type LayerData,
  type LayeredModel,
  type LookOption,
  unpackPackedLayer,
} from "../../../boundary/layeredArt";
import type { PlayerAppearance } from "../../../types/Player";
import type { TeamColors } from "../../../types/Team";
import { prefersReducedMotion } from "../motion";
import { MATCH_STYLE } from "../matchStyle";
import type { LookLayers } from "./compose";
import { buildLookAtlas, type AtlasSheet, type LookAtlas } from "./lookAtlas";
import { lookKey, resolveLook, type ResolvedLook } from "./looks";
import { buildSmoothAtlas } from "./smoothAtlas";
import { buildScaledSmoothAtlas } from "./smoothCanvas";

const LAYERED = parseLayeredModels(manifest);
const FACINGS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"] as const;
const SMOOTH_FPS = 30;
const HERO_GROWTH = 3;
const PREFINISHED_FPS = 10;
const CLASSIC_FPS = 6;

const layers = new Map<string, Promise<LayerData>>();
const packedLayers = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();
const atlases = new Map<string, Promise<LookAtlas<AtlasSheet>>>();

export function layeredArt(model: string): LayeredModel | undefined {
  return LAYERED.get(model);
}

export function isSmoothArt(model: string): boolean {
  return LAYERED.get(model)?.layered.palette === SMOOTH;
}

export function lookOptions(model: string): readonly LookOption[] {
  return LAYERED.get(model)?.layered.options ?? [];
}

export function idleFps(model: string): number {
  const palette = LAYERED.get(model)?.layered.palette;
  if (palette === SMOOTH) return SMOOTH_FPS;
  return palette?.prefinished ? PREFINISHED_FPS : CLASSIC_FPS;
}

export function portraitFps(model: string): number {
  const art = LAYERED.get(model);
  const count = art?.layered.portraitSamples;
  return count ? Math.max(5, idleFps(model) * count / (art.animations["idle"] ?? count)) : idleFps(model);
}

export interface PlayerLookRequest {
  readonly model: string;
  readonly appearance: PlayerAppearance | undefined;
  readonly colors: TeamColors;
}

export type PortraitFacing = "se" | "e";

export type LookView =
  | { readonly kind: "match"; readonly scale: number }
  | { readonly kind: "portrait"; readonly facing: PortraitFacing; readonly motion: boolean; readonly hero: boolean };

const MATCH_VIEW: LookView = { kind: "match", scale: 1 };

export interface LookRequest extends PlayerLookRequest {
  readonly view?: LookView;
}

function viewKey(view: LookView): string {
  return view.kind === "match" ? `match@${String(view.scale)}` : `portrait-${view.facing}${view.motion ? "-motion" : ""}${view.hero ? "-hero" : ""}`;
}

function colourKey(colors: TeamColors): string {
  return `${colors.primary.toString(16)}-${colors.secondary.toString(16)}`;
}

function lookAtlasKey(request: LookRequest, look: ResolvedLook): string {
  return `look:${lookKey(request.model, look)}:${colourKey(request.colors)}:${viewKey(request.view ?? MATCH_VIEW)}`;
}

export function lookTextureKey(request: PlayerLookRequest): string | null {
  const art = LAYERED.get(request.model);
  return art ? lookAtlasKey(request, resolveLook(art, request.appearance)) : null;
}

function portraitIndices(art: LayeredModel, motion: boolean): number[] {
  if (art.layered.palette !== SMOOTH) return portraitFrames(art);
  return motion ? Array.from({ length: art.animations["idle"] ?? 1 }, (_, i) => i) : [0];
}

function frameNames(art: LayeredModel, view: LookView): string[] {
  if (view.kind === "portrait") return portraitIndices(art, view.motion).map((i) => `idle/${view.facing}/${String(i)}`);
  return Object.keys(art.animations).flatMap((anim) =>
    FACINGS.flatMap((facing) =>
      Array.from({ length: art.animations[anim] ?? 0 }, (_, i) => `${anim}/${facing}/${String(i)}`)
    )
  );
}

function portraitFile(view: Extract<LookView, { kind: "portrait" }>, layer: string): string {
  if (view.hero) return view.motion ? "hero-motion" : "hero";
  return view.motion ? "motion" : layer;
}

function layerUrl(request: LookRequest, body: string, layer: string): string {
  const view = request.view ?? MATCH_VIEW;
  if (view.kind === "match") return `${MATCH_STYLE.spritePath}/${request.model}/layered/${body}/${layer}`;
  const file = isSmoothArt(request.model) ? portraitFile(view, layer) : layer;
  return `${MATCH_STYLE.spritePath}/${request.model}/layered/${body}/portrait/${file}`;
}

function keepsLayer(request: LookRequest): boolean {
  const view = request.view ?? MATCH_VIEW;
  return view.kind === "match" || !(view.motion && isSmoothArt(request.model));
}

function loadLayer(request: LookRequest, body: string, layer: string): Promise<LayerData> {
  const url = layerUrl(request, body, layer);
  let pending = layers.get(url);
  if (!pending) {
    const packed = packedLayers.get(url);
    pending = packed ? packed.then((bytes) => unpackPackedLayer(bytes, url)) : fetchLayer(url);
    packedLayers.delete(url);
    const release = () => layers.delete(url);
    pending.then(keepsLayer(request) ? undefined : release, release);
    layers.set(url, pending);
  }
  return pending;
}

async function loadLook(request: LookRequest, look: ResolvedLook): Promise<LookLayers> {
  const load = (names: readonly string[]) => Promise.all(names.map((layer) => loadLayer(request, look.body, layer)));
  const [found, shades] = await Promise.all([load(look.layers), load(look.shades)]);
  return { layers: found, shades };
}

async function buildSmooth(art: LayeredModel, request: LookRequest, look: ResolvedLook): Promise<LookAtlas<AtlasSheet>> {
  const view = request.view ?? MATCH_VIEW;
  const [layer, dodge] = await Promise.all([
    loadLayer(request, look.body, "base"),
    view.kind === "match" && !prefersReducedMotion()
      ? loadLayer(request, look.body, "dodge").catch(() => undefined)
      : undefined,
  ]);
  if (!layer.palette) throw new Error(`${request.model} smooth art has no palette`);
  const scale = view.kind === "match" ? view.scale : 1;
  const size = view.kind === "portrait" && view.hero ? art.frame * HERO_GROWTH : art.frame;
  const input = { layer, ...(dodge && { dodge }), palette: layer.palette, names: frameNames(art, view), size, colors: request.colors, scale };
  return scale < 1 ? buildScaledSmoothAtlas(input) : buildSmoothAtlas(input);
}

async function build(art: LayeredModel, request: LookRequest, look: ResolvedLook): Promise<LookAtlas<AtlasSheet>> {
  const { palette } = art.layered;
  if (palette === SMOOTH) return buildSmooth(art, request, look);
  return buildLookAtlas({
    look: await loadLook(request, look),
    names: frameNames(art, request.view ?? MATCH_VIEW),
    size: art.frame,
    palette,
    colors: request.colors,
  });
}

export function loadLookAtlas(request: LookRequest): Promise<LookAtlas<AtlasSheet>> {
  const art = LAYERED.get(request.model);
  if (!art) return Promise.reject(new Error(`${request.model} has no layered art`));
  const look = resolveLook(art, request.appearance);
  const key = lookAtlasKey(request, look);
  let pending = atlases.get(key);
  if (!pending) {
    pending = build(art, request, look);
    const release = () => atlases.delete(key);
    pending.then(request.view?.kind === "portrait" ? release : undefined, release);
    atlases.set(key, pending);
  }
  return pending;
}

export async function smoothMatchPixels(request: PlayerLookRequest): Promise<number> {
  const art = LAYERED.get(request.model);
  if (art?.layered.palette !== SMOOTH) return 0;
  const body = resolveLook(art, request.appearance).body;
  const match = { ...request, view: MATCH_VIEW };
  const [base, dodge] = await Promise.all([
    layerPixels(layerUrl(match, body, "base")),
    prefersReducedMotion() ? 0 : layerPixels(layerUrl(match, body, "dodge")).catch(() => 0),
  ]);
  return base + dodge;
}

async function layerPixels(url: string): Promise<number> {
  let packed = packedLayers.get(url);
  if (!packed) {
    packed = fetchPackedLayer(url);
    packed.catch(() => packedLayers.delete(url));
    packedLayers.set(url, packed);
  }
  return packedLayerPixels(await packed, url);
}

export function releaseLookAtlas(request: LookRequest): void {
  const art = LAYERED.get(request.model);
  if (!art) return;
  const look = resolveLook(art, request.appearance);
  atlases.delete(lookAtlasKey(request, look));
  if (request.view?.kind === "portrait") return;
  for (const layer of [...look.layers, ...look.shades, "dodge"]) {
    layers.delete(layerUrl(request, look.body, layer));
    packedLayers.delete(layerUrl(request, look.body, layer));
  }
}
