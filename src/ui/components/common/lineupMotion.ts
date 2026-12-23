import { useEffect, useRef, useState } from "react";
import { isSmoothArt, portraitFps } from "../../../game/presentation/layered/layeredModels";
import { deviceRenderScale } from "../../../game/presentation/screenPixels";
import type { TeamColors } from "../../../types/Team";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { backToFront, drawLineup, LINEUP_HEIGHT, LINEUP_WIDTH, type LineupPick } from "./lineupArt";
import { loadPortraitSheet, useFrameClock, useLatched, type PortraitSheet } from "./portraitSheet";

type Figures = readonly PortraitSheet[] | "failed" | null;

function isLoaded(figures: Figures): figures is readonly PortraitSheet[] {
  return figures !== null && figures !== "failed";
}

function useLoadedFigures(picks: readonly LineupPick[], colors: TeamColors, motion: boolean): Figures {
  const key = JSON.stringify([picks, colors.primary, colors.secondary, motion]);
  const [loaded, setLoaded] = useState<{ key: string; figures: Figures }>({ key: "", figures: null });
  useEffect(() => {
    if (picks.length === 0) return;
    let live = true;
    Promise.all(picks.map((pick) => loadPortraitSheet({ ...pick, colors, facing: "e", hero: false }, motion)))
      .then((figures) => {
        if (live) setLoaded({ key, figures: backToFront(figures) });
      })
      .catch((error: unknown) => {
        console.warn("Could not draw a lineup", error);
        if (live) setLoaded({ key, figures: "failed" });
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the picks and colours are keyed by value, not by object identity
  }, [key]);
  if (picks.length === 0) return "failed";
  return loaded.key === key ? loaded.figures : null;
}

function useHovered(element: React.RefObject<HTMLElement | null>): boolean {
  const [hovered, setHovered] = useState(false);
  useEffect(() => {
    const card = element.current?.closest(".mn-anim");
    if (!card) return;
    const start = () => {
      setHovered(true);
    };
    const enter = (event: Event) => {
      if (!(event instanceof PointerEvent) || event.pointerType !== "touch") start();
    };
    const focus = (event: Event) => {
      if (event.target instanceof Element && event.target.matches(":focus-visible")) start();
    };
    const stop = () => {
      setHovered(false);
    };
    card.addEventListener("pointerenter", enter);
    card.addEventListener("pointerleave", stop);
    card.addEventListener("focusin", focus);
    card.addEventListener("focusout", stop);
    return () => {
      card.removeEventListener("pointerenter", enter);
      card.removeEventListener("pointerleave", stop);
      card.removeEventListener("focusin", focus);
      card.removeEventListener("focusout", stop);
    };
  }, [element]);
  return hovered;
}

function stateOf(figures: Figures): Lineup["state"] {
  if (figures === null) return "loading";
  return isLoaded(figures) ? "ready" : "failed";
}

function useResizeCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const bump = () => {
      setCount((n) => n + 1);
    };
    window.addEventListener("resize", bump);
    return () => {
      window.removeEventListener("resize", bump);
    };
  }, []);
  return count;
}

export interface Lineup {
  readonly canvas: React.RefObject<HTMLCanvasElement | null>;
  readonly state: "loading" | "failed" | "ready";
}

interface LineupShow {
  readonly picks: readonly LineupPick[];
  readonly colors: TeamColors;
  readonly animate: boolean;
  readonly waitForMotion: boolean;
}

function useFigures(show: LineupShow, moving: boolean): Figures {
  const smooth = show.picks.some((pick) => isSmoothArt(pick.model));
  const wantsMotion = useLatched(moving) && smooth;
  const stillPicks = show.waitForMotion && !wantsMotion ? [] : show.picks;
  const still = useLoadedFigures(stillPicks, show.colors, false);
  const motion = useLoadedFigures(wantsMotion ? show.picks : [], show.colors, true);
  return wantsMotion && isLoaded(motion) ? motion : still;
}

export function useLineup(show: LineupShow): Lineup {
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const moving = (useHovered(canvas) || show.animate) && !reduced;
  const figures = useFigures(show, moving);
  const ratio = deviceRenderScale();
  const resized = useResizeCount();
  const model = show.picks[0]?.model;
  useEffect(() => {
    const element = canvas.current;
    if (!element || !isLoaded(figures)) return;
    const width = Math.round((element.clientWidth || LINEUP_WIDTH) * ratio);
    element.width = width;
    element.height = Math.round((width * LINEUP_HEIGHT) / LINEUP_WIDTH);
    drawLineup(element, figures, { model, tick: 0 });
  }, [figures, ratio, moving, resized, model]);
  const animated = moving && isLoaded(figures) && figures.some((figure) => figure.frames.length > 1);
  useFrameClock(animated, model ? portraitFps(model) : 1, (tick) => {
    if (canvas.current && isLoaded(figures)) drawLineup(canvas.current, figures, { model, tick });
  });
  return { canvas, state: stateOf(figures) };
}
