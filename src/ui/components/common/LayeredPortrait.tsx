import { useEffect, useRef, useState } from "react";
import { pageCanvas } from "../../../game/presentation/layered/atlasCanvas";
import { loadLookAtlas, portraitFps } from "../../../game/presentation/layered/layeredModels";
import type { AtlasSheet, LookAtlas } from "../../../game/presentation/layered/lookAtlas";
import type { PlayerAppearance } from "../../../types/Player";
import type { TeamColors } from "../../../types/Team";
import { PortraitCanvas } from "./portraitCanvas";
import { wholePixelSize } from "./portraitSize";

interface LayeredPortraitProps {
  readonly model: string;
  readonly label: string;
  readonly appearance: PlayerAppearance | undefined;
  readonly colors: TeamColors;
  readonly size: number;
  readonly animate: boolean;
  readonly wholePixels: boolean;
}

interface Sheet {
  readonly atlas: LookAtlas<AtlasSheet>;
  readonly images: readonly HTMLCanvasElement[];
  readonly names: readonly string[];
  readonly side: number;
  readonly ox: number;
  readonly oy: number;
}

function toSheet(atlas: LookAtlas<AtlasSheet>): Sheet {
  const images = atlas.pages.map((element) => pageCanvas(element));
  const names = Object.keys(atlas.frames).sort((a, b) => Number(a.split("/", 3)[2]) - Number(b.split("/", 3)[2]));
  const frames = Object.values(atlas.frames);
  const left = Math.min(...frames.map((frame) => frame.sx));
  const right = Math.max(...frames.map((frame) => frame.sx + frame.w));
  const top = Math.min(...frames.map((frame) => frame.sy));
  const bottom = Math.max(...frames.map((frame) => frame.sy + frame.h));
  const side = Math.max(right - left, bottom - top) + 8;
  return { atlas, images, names, side, ox: Math.floor((left + right - side) / 2), oy: bottom - side + 4 };
}

function drawFrame(canvas: HTMLCanvasElement, sheet: Sheet, index: number): number {
  const rect = sheet.atlas.frames[sheet.names[index] ?? ""];
  const ctx = canvas.getContext("2d");
  const image = rect ? sheet.images[rect.page] : undefined;
  if (!rect || !ctx || !image) return 0;
  const { side, ox, oy } = sheet;
  canvas.width = canvas.height = side;
  ctx.clearRect(0, 0, side, side);
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h, rect.sx - ox, rect.sy - oy, rect.w, rect.h);
  return side;
}

export function LayeredPortrait(props: LayeredPortraitProps) {
  const { model, appearance, colors, animate } = props;
  const lookKey = JSON.stringify(appearance ?? {});
  const canvas = useRef<HTMLCanvasElement>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [hover, setHover] = useState(false);
  const [side, setSide] = useState(0);

  useEffect(() => {
    let live = true;
    loadLookAtlas({ model, appearance, colors, view: { kind: "portrait", facing: "se", motion: false } })
      .then((atlas) => {
        if (live) setSheet(toSheet(atlas));
      })
      .catch((error: unknown) => {
        console.warn(`Could not build the portrait look for ${model}`, error);
        if (live) setSheet(null);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the look is keyed by value, not by object identity
  }, [model, lookKey, colors.primary, colors.secondary]);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    if (!sheet) {
      el.getContext("2d")?.clearRect(0, 0, el.width, el.height);
      return;
    }
    setSide(drawFrame(el, sheet, 0));
    if (!animate && !hover) return;
    let frame = 0;
    const timer = setInterval(() => {
      frame = (frame + 1) % Math.max(sheet.names.length, 1);
      drawFrame(el, sheet, frame);
    }, 1000 / portraitFps(model));
    return () => {
      clearInterval(timer);
    };
  }, [sheet, animate, hover, model]);

  const shown = props.wholePixels ? wholePixelSize(side, props.size) : props.size;
  return <PortraitCanvas ref={canvas} label={props.label} model={model} shown={shown} onHover={setHover} />;
}
