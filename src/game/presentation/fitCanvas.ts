import Phaser from "phaser";
import { deviceRenderScale } from "./screenPixels";

type Scale = Pick<Phaser.Scale.ScaleManager, "width" | "height" | "zoom" | "resize" | "setZoom">;

type FittedGame = Pick<Phaser.Game, "isBooted" | "scale" | "events" | "canvas">;

interface Box {
  readonly width: number;
  readonly height: number;
}

function fitCanvas(manager: Scale, box: Box, ratio: number): void {
  const width = Math.max(1, Math.round(box.width * ratio));
  const height = Math.max(1, Math.round(box.height * ratio));
  if (manager.zoom !== 1 / ratio) manager.setZoom(1 / ratio);
  if (manager.width === width && manager.height === height) return;
  manager.resize(width, height);
}

export function keepCanvasFitted(game: FittedGame, container: HTMLElement): () => void {
  const refit = () => {
    if (game.isBooted) fitCanvas(game.scale, container.getBoundingClientRect(), deviceRenderScale());
  };
  const ready = () => {
    Phaser.Display.Canvas.CanvasInterpolation.setBicubic(game.canvas);
    refit();
  };
  game.events.once(Phaser.Core.Events.READY, ready);
  window.addEventListener("resize", refit);
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(refit);
  observer?.observe(container);
  return () => {
    observer?.disconnect();
    window.removeEventListener("resize", refit);
    game.events.off(Phaser.Core.Events.READY, ready);
  };
}
