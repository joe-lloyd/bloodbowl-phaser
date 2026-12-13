import { useEffect, useRef, useState } from "react";
import { isSmoothArt, portraitFps } from "../../../game/presentation/layered/layeredModels";
import { deviceRenderScale } from "../../../game/presentation/screenPixels";
import type { PlayerAppearance } from "../../../types/Player";
import type { TeamColors } from "../../../types/Team";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { PortraitCanvas } from "./portraitCanvas";
import {
  drawSheetFrame,
  loadPortraitSheet,
  sheetKey,
  useFrameClock,
  useLatched,
  type PortraitSheet,
  type SheetRequest,
} from "./portraitSheet";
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

const MARGIN = 4;
const HERO_FROM_PX = 160;

function sheetSide(sheet: PortraitSheet): number {
  const { box } = sheet;
  return Math.max(box.right - box.left, box.bottom - box.top) + 2 * MARGIN;
}

function useSheet(request: SheetRequest | null, motion: boolean): PortraitSheet | null {
  const key = request ? `${sheetKey(request)}:${String(motion)}` : "";
  const [loaded, setLoaded] = useState<{ key: string; sheet: PortraitSheet | null }>({ key: "", sheet: null });
  useEffect(() => {
    if (!request) return;
    let live = true;
    loadPortraitSheet(request, motion)
      .then((sheet) => {
        if (live) setLoaded({ key, sheet });
      })
      .catch((error: unknown) => {
        console.warn(`Could not build the portrait look for ${request.model}`, error);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the look is keyed by value, not by object identity
  }, [key]);
  return key !== "" && loaded.key === key ? loaded.sheet : null;
}

function draw(canvas: HTMLCanvasElement, sheet: PortraitSheet, index: number): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  const side = sheetSide(sheet);
  const scale = canvas.width / side;
  const { box } = sheet;
  const left = Math.floor((box.left + box.right - side) / 2);
  const top = box.bottom + MARGIN - side;
  context.clearRect(0, 0, canvas.width, canvas.height);
  drawSheetFrame(context, sheet, { index, at: { x: -left * scale, y: -top * scale, scale } });
}

function usePortrait(request: SheetRequest, moving: boolean): PortraitSheet | null {
  const still = useSheet(request, false);
  const wantsMotion = useLatched(moving) && isSmoothArt(request.model);
  const motion = useSheet(wantsMotion ? request : null, true);
  return motion ?? still;
}

function shownSize(sheet: PortraitSheet | null, props: Pick<LayeredPortraitProps, "size" | "wholePixels">): number {
  if (!props.wholePixels || !sheet || sheet.smooth) return props.size;
  return wholePixelSize(sheetSide(sheet), props.size);
}

export function LayeredPortrait(props: LayeredPortraitProps) {
  const { model, appearance, colors, animate } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState(false);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const moving = (animate || hover) && !reduced;
  const backing = Math.max(1, Math.round(props.size * deviceRenderScale()));
  const sheet = usePortrait({ model, appearance, colors, facing: "se", hero: backing >= HERO_FROM_PX }, moving);
  const shown = shownSize(sheet, props);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    element.width = element.height = Math.max(1, Math.round(shown * deviceRenderScale()));
    if (sheet) draw(element, sheet, 0);
  }, [sheet, shown, moving]);

  useFrameClock(moving && (sheet?.frames.length ?? 0) > 1, portraitFps(model), (tick) => {
    if (canvas.current && sheet) draw(canvas.current, sheet, tick);
  });

  return <PortraitCanvas ref={canvas} label={props.label} model={model} shown={shown} smooth={sheet?.smooth ?? true} onHover={setHover} />;
}
