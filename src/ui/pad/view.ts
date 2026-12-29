import { bestBy } from "../../game/core/order";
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

const inMain = (controls: readonly HTMLElement[]) =>
  controls.filter((control) => control.closest("[data-pad-main]"));

const goesBack = (control: HTMLElement) => control.matches("[data-pad-back]");

export const showsMain = (controls: readonly HTMLElement[]): boolean =>
  inMain(controls).some((control) => isEnabled(control) && isInView(control));

export function firstInView(controls: readonly HTMLElement[]): HTMLElement | null {
  const open = controls.filter((control) => isEnabled(control));
  const main = inMain(open);
  const choices = main.length > 0 ? main : open;
  return (
    choices.find((control) => !goesBack(control) && sight(control).whole) ??
    choices.find((control) => sight(control).any) ??
    null
  );
}

export function nearestInView(
  { x, y }: { readonly x: number; readonly y: number },
  controls: readonly HTMLElement[]
): HTMLElement | null {
  const main = inMain(controls).filter((control) => isEnabled(control) && isInView(control));
  const nearest = bestBy(main, (control) => {
    const box = control.getBoundingClientRect();
    return -Math.hypot(
      Math.max(box.left - x, 0, x - box.right),
      Math.max(box.top - y, 0, y - box.bottom)
    );
  });
  return nearest ?? null;
}

export function activeInView(controls: readonly HTMLElement[]): HTMLElement | null {
  const active = controls.find((control) => control === document.activeElement);
  return active && isEnabled(active) && isInView(active) ? active : null;
}

export function firstOnPage(controls: readonly HTMLElement[]): HTMLElement | null {
  const open = controls.filter((control) => isEnabled(control));
  return (
    activeInView(open) ??
    firstInView(open) ??
    inMain(open)[0] ??
    open[0] ??
    null
  );
}
