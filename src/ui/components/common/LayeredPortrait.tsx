import { useEffect, useRef, useState } from "react";
import { isSmoothArt, portraitFps } from "../../../game/presentation/layered/layeredModels";
import { deviceRenderScale } from "../../../game/presentation/screenPixels";
import type { PlayerAppearance } from "../../../types/Player";
import type { TeamColors } from "../../../types/Team";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { findHead, pointedHead, type HeadShot } from "./headShot";
import { PortraitCanvas } from "./portraitCanvas";
import {
  drawSheetFrame,
  loadPortraitSheet,
  portraitRequest,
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
  readonly head?: boolean;
}

const MARGIN = 4;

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

interface Cut {
  readonly left: number;
  readonly top: number;
  readonly side: number;
}

const LOOK_PX = 96;
const heads = new WeakMap<PortraitSheet, HeadShot>();

function wholeFigure(sheet: PortraitSheet): Cut {
  const { box } = sheet;
  const side = sheetSide(sheet);
  return { left: Math.floor((box.left + box.right - side) / 2), top: box.bottom + MARGIN - side, side };
}

function paint(canvas: HTMLCanvasElement, sheet: PortraitSheet, { index, cut }: { index: number; cut: Cut }): CanvasRenderingContext2D | null {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const scale = canvas.width / cut.side;
  context.clearRect(0, 0, canvas.width, canvas.height);
  drawSheetFrame(context, sheet, { index, at: { x: -cut.left * scale, y: -cut.top * scale, scale } });
  return context;
}

function lookForHead(sheet: PortraitSheet): HeadShot {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = LOOK_PX;
  const pixels = paint(canvas, sheet, { index: 0, cut: wholeFigure(sheet) })?.getImageData(0, 0, LOOK_PX, LOOK_PX).data;
  return pixels ? findHead(pixels, LOOK_PX) : { x: 0, y: 0, side: 1 };
}

function headCut(model: string, sheet: PortraitSheet): Cut {
  const head = pointedHead(model) ?? heads.get(sheet) ?? lookForHead(sheet);
  heads.set(sheet, head);
  const { left, top, side } = wholeFigure(sheet);
  return { left: left + head.x * side, top: top + head.y * side, side: head.side * side };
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
  const { model, appearance, colors, animate, head = false } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState(false);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const moving = (animate || hover) && !reduced;
  const sheet = usePortrait(portraitRequest({ model, appearance, colors }, head ? props.size * 2 : props.size), moving);
  const shown = shownSize(sheet, props);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    element.width = element.height = Math.max(1, Math.round(shown * deviceRenderScale()));
    if (sheet) paint(element, sheet, { index: 0, cut: head ? headCut(model, sheet) : wholeFigure(sheet) });
  }, [sheet, shown, moving, head, model]);

  useFrameClock(moving && (sheet?.frames.length ?? 0) > 1, portraitFps(model), (tick) => {
    if (canvas.current && sheet) paint(canvas.current, sheet, { index: tick, cut: head ? headCut(model, sheet) : wholeFigure(sheet) });
  });

  return <PortraitCanvas ref={canvas} label={props.label} model={model} shown={shown} smooth={sheet?.smooth ?? true} onHover={setHover} />;
}
