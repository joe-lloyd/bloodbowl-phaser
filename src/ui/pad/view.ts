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

<<<<<<< HEAD
export function firstInView(controls: readonly HTMLElement[]): HTMLElement | null {
  const open = controls.filter((control) => isEnabled(control));
  return (
    open.find((control) => sight(control).whole) ??
    open.find((control) => sight(control).any) ??
=======
const inMain = (controls: readonly HTMLElement[]) =>
  controls.filter((control) => control.closest("[data-pad-main]"));

export function firstInView(controls: readonly HTMLElement[]): HTMLElement | null {
  const open = controls.filter((control) => isEnabled(control));
  const main = inMain(open);
  const choices = main.length > 0 ? main : open;
  return (
    choices.find((control) => sight(control).whole) ??
    choices.find((control) => sight(control).any) ??
>>>>>>> t3/pad-match-gaps
    null
  );
}

export function firstOnPage(controls: readonly HTMLElement[]): HTMLElement | null {
  const open = controls.filter((control) => isEnabled(control));
<<<<<<< HEAD
  const main = open.filter((control) => control.closest("[data-pad-main]"));
  return (
    open.find((control) => control === document.activeElement && isInView(control)) ??
    firstInView(main) ??
    main[0] ??
=======
  return (
    open.find((control) => control === document.activeElement && isInView(control)) ??
    firstInView(open) ??
    inMain(open)[0] ??
>>>>>>> t3/pad-match-gaps
    open[0] ??
    null
  );
}
