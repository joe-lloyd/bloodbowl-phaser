import type { AtlasSheet } from "./lookAtlas";

export function pageCanvas(page: AtlasSheet): HTMLCanvasElement {
  if (!("pixels" in page)) return page;
  const canvas = document.createElement("canvas");
  canvas.width = page.width;
  canvas.height = page.height;
  canvas.getContext("2d")?.putImageData(new ImageData(page.pixels, page.width, page.height), 0, 0);
  return canvas;
}
