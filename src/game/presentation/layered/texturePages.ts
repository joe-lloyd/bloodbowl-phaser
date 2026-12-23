import Phaser from "phaser";
import type { AtlasRect } from "./lookAtlas";

type WebGLRenderer = Phaser.Renderer.WebGL.WebGLRenderer;
type Wrapper = Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper;

const BYTES_PER_PIXEL = 4;
const BYTES_PER_FRAME = 4_000_000;

export interface PixelPage {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}

function emptyPage({ renderer, page }: { renderer: WebGLRenderer; page: PixelPage }): Wrapper {
  const { gl } = renderer;
  return renderer.createTexture2D(
    0, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.RGBA, undefined, page.width, page.height, false, true, false
  );
}

function fillRows(renderer: WebGLRenderer, wrapper: Wrapper, { page, from, rows }: { page: PixelPage; from: number; rows: number }): void {
  const { gl } = renderer;
  const stride = page.width * BYTES_PER_PIXEL;
  gl.activeTexture(gl.TEXTURE0);
  const bound: unknown = gl.getParameter(gl.TEXTURE_BINDING_2D);
  gl.bindTexture(gl.TEXTURE_2D, wrapper.webGLTexture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texSubImage2D(
    gl.TEXTURE_2D, 0, 0, from, page.width, rows, gl.RGBA, gl.UNSIGNED_BYTE, page.pixels.subarray(from * stride, (from + rows) * stride)
  );
  gl.bindTexture(gl.TEXTURE_2D, bound instanceof WebGLTexture ? bound : null);
}

export async function uploadPages(
  renderer: WebGLRenderer,
  pages: readonly PixelPage[],
  turn: () => Promise<void>
): Promise<Wrapper[]> {
  const wrappers: Wrapper[] = [];
  for (const page of pages) {
    const wrapper = emptyPage({ renderer, page });
    wrappers.push(wrapper);
    const step = Math.max(1, Math.floor(BYTES_PER_FRAME / (page.width * BYTES_PER_PIXEL)));
    for (let from = 0; from < page.height; from += step) {
      await turn();
      fillRows(renderer, wrapper, { page, from, rows: Math.min(step, page.height - from) });
    }
  }
  return wrappers;
}

export interface ShownFrame {
  readonly name: string;
  readonly rect: AtlasRect;
}

function placeFrame(texture: Phaser.Textures.Texture, size: number, { name, rect }: ShownFrame): void {
  const { page, x, y, w, h, sx, sy } = rect;
  const source = texture.source[page];
  const frame = texture.has(name) ? texture.get(name) : texture.add(name, page, x, y, w, h);
  if (!frame || !source) return;
  frame.source = source;
  frame.sourceIndex = page;
  frame.setSize(w, h, x, y);
  frame.setTrim(size, size, sx, sy, w, h);
}

export function showPages(
  textures: Phaser.Textures.TextureManager,
  key: string,
  shown: { readonly size: number; readonly pages: readonly Wrapper[]; readonly frames: readonly ShownFrame[] }
): void {
  const [first] = shown.pages;
  if (!first) return;
  const texture = textures.exists(key) ? textures.get(key) : textures.create(key, first, first.width, first.height);
  if (!texture) return;
  const old = texture.source;
  texture.source = shown.pages.map((page) => new Phaser.Textures.TextureSource(texture, page, page.width, page.height, false));
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
  for (const frame of shown.frames) placeFrame(texture, shown.size, frame);
  for (const source of old) if (source.glTexture !== first) source.destroy();
}
