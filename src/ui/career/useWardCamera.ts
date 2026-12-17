import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import type { Stop } from "./week";

function panLeft(view: HTMLElement, x: number, fits: boolean) {
  const { scrollWidth, clientWidth } = view;
  if (fits) {
    const margin = Math.max(0, scrollWidth * .1 - 100);
    return Math.min((scrollWidth - clientWidth) / 3, margin);
  }
  const west = x < scrollWidth * .32 && view.scrollHeight <= view.clientHeight + 1;
  return (west ? scrollWidth * .155 : x) - clientWidth / 2;
}

function center(view: HTMLElement, focus: Stop, mode: "tour" | "visit" | "overview") {
  const marker = view.querySelector<HTMLElement>('[data-stop="' + focus + '"]');
  if (!marker) return;
  const fits = view.scrollWidth < view.clientWidth * 1.14 && view.clientWidth >= 800;
  const left = panLeft(view, marker.offsetLeft, fits);
  const keepTop = (fits && view.scrollHeight <= view.clientHeight * 1.2) || (mode !== "visit" && marker.offsetTop < view.scrollHeight * .42);
  const y = keepTop ? 0 : marker.offsetTop;
  const instant = mode === "overview" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  view.scrollTo({ left, top: y - view.clientHeight * .43, behavior: instant ? "instant" : "smooth" });
}

function useDrag() {
  const start = useRef<{ x: number; y: number; left: number; top: number } | undefined>(undefined);
  const moved = useRef(false);
  function down(e: PointerEvent<HTMLDivElement>) {
    moved.current = false;
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const origin = start.current;
    if (!origin || !e.buttons) return;
    const dx = origin.x - e.clientX;
    const dy = origin.y - e.clientY;
    if (!moved.current && Math.hypot(dx, dy) < 5) return;
    moved.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.scrollTo(origin.left + dx, origin.top + dy);
  }
  function release() { start.current = undefined; }
  function click(e: MouseEvent) {
    if (moved.current && e.detail > 0) e.stopPropagation();
  }
  return { onPointerDown: down, onPointerMove: move, onPointerUp: release, onPointerCancel: release, onClickCapture: click };
}

function useFocus(home: Stop, guide?: Stop) {
  const view = useRef<HTMLDivElement>(null);
  const target = useRef<Stop | undefined>(undefined);
  function aim(stop: Stop) {
    target.current = stop;
    if (view.current) center(view.current, stop, "visit");
  }
  function release() { target.current = undefined; }
  useLayoutEffect(() => {
    const el = view.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (guide) {
        const showBoth = guide === "Treatment" && el.clientWidth >= el.scrollWidth / 2 + 90;
        center(el, showBoth ? "Training" : guide, "tour");
      } else {
        center(el, target.current ?? home, target.current ? "visit" : "overview");
      }
    });
    observer.observe(el);
    return () => { observer.disconnect(); };
  }, [home, guide]);
  return { view, aim, release };
}

export function useWardCamera(home: Stop, guide?: Stop) {
  const { view, aim, release } = useFocus(home, guide);
  const [zoom, resize] = useState(1);
  const drag = useDrag();
  const pivot = useRef<{ x: number; y: number } | null>(null);
  function setZoom(level: number) {
    const el = view.current;
    if (!el) return;
    pivot.current = {
      x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
      y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
    };
    resize(level);
  }
  useLayoutEffect(() => {
    const el = view.current;
    const at = pivot.current;
    if (!el || !at) return;
    el.scrollTo(el.scrollWidth * at.x - el.clientWidth / 2, el.scrollHeight * at.y - el.clientHeight / 2);
    pivot.current = null;
  }, [zoom, view]);
  return { view, zoom, setZoom, drag, aim, release };
}
