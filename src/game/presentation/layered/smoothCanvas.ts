import type { LookAtlas } from "./lookAtlas";
import { atlasFrames, paintSmoothCell, planSmoothAtlas, type SmoothAtlasInput } from "./smoothAtlas";

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const found = canvas.getContext("2d");
  if (!found) throw new Error("No 2D canvas for the player atlas");
  found.imageSmoothingEnabled = true;
  found.imageSmoothingQuality = "high";
  return found;
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function buildScaledSmoothAtlas(input: SmoothAtlasInput): LookAtlas<HTMLCanvasElement> {
  const plan = planSmoothAtlas(input);
  const { scale } = input;
  const width = Math.max(1, ...plan.placed.map((cell) => cell.w / scale));
  const height = Math.max(1, ...plan.placed.map((cell) => cell.h / scale));
  const scratch = canvasOf(width, height);
  const scratchContext = context(scratch);
  const image = scratchContext.createImageData(width, height);
  const pages = plan.heights.map((pageHeight) => canvasOf(plan.width, pageHeight));
  const contexts = pages.map((page) => context(page));
  for (const cell of plan.placed) {
    const w = cell.w / scale;
    const h = cell.h / scale;
    for (let row = 0; row < h; row += 1) image.data.fill(0, row * width * 4, (row * width + w) * 4);
    paintSmoothCell({ pixels: image.data, width, x: 0, y: 0 }, cell, plan);
    scratchContext.putImageData(image, 0, 0, 0, 0, w, h);
    contexts[cell.page]?.drawImage(scratch, 0, 0, w, h, cell.px, cell.py, cell.w, cell.h);
  }
  scratch.width = 1;
  scratch.height = 1;
  return { size: input.size * scale, pages, frames: atlasFrames(plan) };
}
