import { type RefObject, useLayoutEffect } from "react";

interface PickerSpot {
  hash: string;
  scrollTop: number;
}

const memory: { spot: PickerSpot | null; pending: boolean } = { spot: null, pending: false };

const tabOf = (hash: string): string => hash || "#standard";

const scrollerOf = (node: Element | null): Element | null =>
  node?.closest(".hud-scroll") ?? document.scrollingElement;

export function rememberPickerSpot(node: Element | null, hash: string): void {
  memory.spot = { hash: tabOf(hash), scrollTop: scrollerOf(node)?.scrollTop ?? 0 };
  memory.pending = true;
}

export function scrollMenuToTop(): void {
  const scroller = document.querySelector(".mn-main") ?? document.scrollingElement;
  if (scroller) scroller.scrollTop = 0;
}

export function pickerSpot(): PickerSpot | null {
  return memory.spot;
}

const RESTORE_WINDOW_MS = 3000;

export function useRestorePickerScroll(
  page: RefObject<HTMLElement | null>,
  hash: string
): void {
  useLayoutEffect(() => {
    const spot = memory.spot;
    const scroller = scrollerOf(page.current);
    if (!spot || !scroller || !memory.pending || spot.hash !== tabOf(hash)) return;
    const until = performance.now() + RESTORE_WINDOW_MS;
    let frame = 0;
    const settle = () => {
      scroller.scrollTop = spot.scrollTop;
      const reached = Math.abs(scroller.scrollTop - spot.scrollTop) < 2;
      if (!reached && performance.now() < until) frame = requestAnimationFrame(settle);
      else memory.pending = false;
    };
    settle();
    const stop = () => {
      cancelAnimationFrame(frame);
    };
    const interrupt = () => {
      memory.pending = false;
      stop();
    };
    scroller.addEventListener("wheel", interrupt, { once: true });
    scroller.addEventListener("touchstart", interrupt, { once: true });
    return () => {
      stop();
      scroller.removeEventListener("wheel", interrupt);
      scroller.removeEventListener("touchstart", interrupt);
    };
  }, [page, hash]);
}
