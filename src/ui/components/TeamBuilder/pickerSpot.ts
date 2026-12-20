import { type RefObject, useLayoutEffect } from "react";

type PickerSpot = { hash: string; scrollTop: number };

let saved: PickerSpot | null = null;

const tabOf = (hash: string): string => hash || "#standard";

const scrollerOf = (node: Element | null): Element | null =>
  node?.closest(".hud-scroll") ?? document.scrollingElement;

export function rememberPickerSpot(node: Element | null, hash: string): void {
  saved = { hash: tabOf(hash), scrollTop: scrollerOf(node)?.scrollTop ?? 0 };
}

export function pickerSpot(): PickerSpot | null {
  return saved;
}

const RESTORE_WINDOW_MS = 3000;

export function useRestorePickerScroll(
  page: RefObject<HTMLElement | null>,
  hash: string
): void {
  useLayoutEffect(() => {
    const spot = saved;
    const scroller = scrollerOf(page.current);
    if (!spot || !scroller || spot.scrollTop === 0 || spot.hash !== tabOf(hash)) return;
    const until = performance.now() + RESTORE_WINDOW_MS;
    let frame = 0;
    const settle = () => {
      scroller.scrollTop = spot.scrollTop;
      const reached = Math.abs(scroller.scrollTop - spot.scrollTop) < 2;
      if (!reached && performance.now() < until) frame = requestAnimationFrame(settle);
    };
    settle();
    const stop = () => cancelAnimationFrame(frame);
    scroller.addEventListener("wheel", stop, { once: true });
    scroller.addEventListener("touchstart", stop, { once: true });
    return () => {
      stop();
      scroller.removeEventListener("wheel", stop);
      scroller.removeEventListener("touchstart", stop);
    };
  }, [page, hash]);
}
