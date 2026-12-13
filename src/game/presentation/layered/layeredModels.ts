import manifest from "../spriteManifest.json";
import {
  fetchLayer,
  parseLayeredModels,
  portraitFrames,
  type LayerData,
  type LayeredModel,
  type LookOption,
} from "../../../boundary/layeredArt";
import type { PlayerAppearance } from "../../../types/Player";
import type { TeamColors } from "../../../types/Team";
import { MATCH_STYLE } from "../matchStyle";
import { composeFrame, type LookLayers } from "./compose";
import { finishFrame, type FinishedFrame } from "./finish";
import { buildLookAtlas, type LookAtlas } from "./lookAtlas";
import { colourTable } from "./paint";
import { lookKey, resolveLook, type ResolvedLook } from "./looks";

const LAYERED = parseLayeredModels(manifest);
const FACINGS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"] as const;

const layers = new Map<string, Promise<LayerData>>();
const atlases = new Map<string, Promise<LookAtlas>>();

export function layeredArt(model: string): LayeredModel | undefined {
  return LAYERED.get(model);
}

export function lookOptions(model: string): readonly LookOption[] {
  return LAYERED.get(model)?.layered.options ?? [];
}

export function idleFps(model: string): number {
  return LAYERED.get(model)?.layered.palette.prefinished ? 10 : 6;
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

export function lookTextureKey(request: PlayerLookRequest): string | null {
  const art = LAYERED.get(request.model);
  return art ? lookAtlasKey(request, resolveLook(art, request.appearance)) : null;
}

type LookScope = "match" | "portrait";

export interface LookRequest {
  readonly model: string;
  readonly appearance: PlayerAppearance | undefined;
  readonly colors: TeamColors;
  readonly scope?: LookScope;
}

function frameNames(art: LayeredModel, scope: LookScope): string[] {
  if (scope === "portrait") return portraitFrames(art).map((i) => `idle/se/${String(i)}`);
  return Object.keys(art.animations).flatMap((anim) =>
    FACINGS.flatMap((facing) =>
      Array.from({ length: art.animations[anim] ?? 0 }, (_, i) => `${anim}/${facing}/${String(i)}`)
    )
  );
}

function loadLayer(request: LookRequest, body: string, layer: string): Promise<LayerData> {
  const folder = request.scope === "portrait" ? `${body}/portrait` : body;
  const url = `${MATCH_STYLE.spritePath}/${request.model}/layered/${folder}/${layer}`;
  let pending = layers.get(url);
  if (!pending) {
    pending = fetchLayer(url);
    const release = () => layers.delete(url);
    pending.then(request.scope === "portrait" ? undefined : release, release);
    layers.set(url, pending);
  }
  return pending;
}

function colourKey(colors: TeamColors): string {
  return `${colors.primary.toString(16)}-${colors.secondary.toString(16)}`;
}

function lookAtlasKey(request: LookRequest, look: ResolvedLook): string {
  return `look:${lookKey(request.model, look)}:${colourKey(request.colors)}:${request.scope ?? "match"}`;
}

async function loadLook(request: LookRequest, look: ResolvedLook): Promise<LookLayers> {
  const load = (names: readonly string[]) => Promise.all(names.map((layer) => loadLayer(request, look.body, layer)));
  const [layers, shades] = await Promise.all([load(look.layers), load(look.shades)]);
  return { layers, shades };
}

async function build(art: LayeredModel, request: LookRequest, look: ResolvedLook): Promise<LookAtlas> {
  return buildLookAtlas({
    look: await loadLook(request, look),
    names: frameNames(art, request.scope ?? "match"),
    size: art.frame,
    palette: art.layered.palette,
    colors: request.colors,
  });
}

export function loadLookAtlas(request: LookRequest): Promise<LookAtlas> {
  const art = LAYERED.get(request.model);
  if (!art) return Promise.reject(new Error(`${request.model} has no layered art`));
  const look = resolveLook(art, request.appearance);
  const key = lookAtlasKey(request, look);
  let pending = atlases.get(key);
  if (!pending) {
    pending = build(art, request, look);
    const release = () => atlases.delete(key);
    pending.then(request.scope === "portrait" ? release : undefined, release);
    atlases.set(key, pending);
  }
  return pending;
}

export interface PortraitFrames {
  readonly frames: readonly FinishedFrame[];
  readonly table: Uint8ClampedArray;
  readonly fps: number;
}

export async function loadPortraitFrames(request: PlayerLookRequest): Promise<PortraitFrames> {
  const art = LAYERED.get(request.model);
  if (!art) throw new Error(`${request.model} has no layered art`);
  const portrait: LookRequest = { ...request, scope: "portrait" };
  const look = await loadLook(portrait, resolveLook(art, request.appearance));
  return {
    frames: portraitFrames(art).map((i) =>
      finishFrame(composeFrame(look, `idle/e/${String(i)}`), art.layered.palette)
    ),
    table: colourTable(art.layered.palette, request.colors),
    fps: portraitFps(request.model),
  };
}

export function releaseLookAtlas(request: LookRequest): void {
  const art = LAYERED.get(request.model);
  if (art) atlases.delete(lookAtlasKey(request, resolveLook(art, request.appearance)));
}
