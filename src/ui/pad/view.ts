import { isEnabled } from "./controls";
import { scrollerOf } from "./places";

function sight(control: HTMLElement): { any: boolean; whole: boolean } {
  const box = control.getBoundingClientRect();
  const frame = scrollerOf(control)?.getBoundingClientRect();
  const top = Math.max(0, frame?.top ?? 0);
  const bottom = Math.min(innerHeight, frame?.bottom ?? innerHeight);
  return {
    any: box.bottom > top && box.top < bottom,
    whole: box.top >= top && box.bottom <= bottom,
  };
}

export const isInView = (control: HTMLElement): boolean => sight(control).any;

export function firstInView(controls: readonly HTMLElement[]): HTMLElement | null {
  const open = controls.filter((control) => isEnabled(control));
  return (
    open.find((control) => sight(control).whole) ??
    open.find((control) => sight(control).any) ??
    null
  );
}

export function firstOnPage(controls: readonly HTMLElement[]): HTMLElement | null {
  const open = controls.filter((control) => isEnabled(control));
  const main = open.filter((control) => control.closest("[data-pad-main]"));
  return (
    open.find((control) => control === document.activeElement && isInView(control)) ??
    firstInView(main) ??
    main[0] ??
    open[0] ??
    null
  );
}
