const MAX_RENDER_SCALE = 2;

interface ScaleZoom {
  readonly zoom: number;
}

function renderScale(devicePixelRatio: number): number {
  return Math.min(Math.max(devicePixelRatio, 1), MAX_RENDER_SCALE);
}

export function deviceRenderScale(): number {
  return renderScale(globalThis.devicePixelRatio || 1);
}

export function canvasPixelsPerScreenPixel(scale: ScaleZoom): number {
  return scale.zoom > 0 ? 1 / scale.zoom : 1;
}

export function screenZoom(scene: { scale: ScaleZoom; cameras: { main: { zoom: number } } }): number {
  return scene.cameras.main.zoom / canvasPixelsPerScreenPixel(scene.scale);
}

