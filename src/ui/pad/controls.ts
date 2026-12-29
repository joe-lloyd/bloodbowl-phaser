import { pressHotkeyIn } from "../hotkeys";
import { nearestBox } from "./nearest";
import type { PadHeading } from "../../types/gameEvents/pad";

const CONTROLS = [
  "button",
  "a[href]",
  "select",
  "summary",
  "input[type=checkbox]",
  "input[type=radio]",
  "input[type=range]",
  "input[type=number]",
].join(",");

const FOCUS_ATTRIBUTE = "data-pad-focus";

export const isShown = (element: HTMLElement): boolean =>
  element.getClientRects().length > 0;

export const isEnabled = (element: HTMLElement): boolean =>
  !element.matches(":disabled, [aria-disabled=true]");

export function controlsIn(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(CONTROLS)].filter((control) =>
    isShown(control)
  );
}

export function firstChoice(controls: readonly HTMLElement[]): HTMLElement | null {
  const open = controls.filter((control) => isEnabled(control));
  return (
    open.find((control) => control === document.activeElement) ??
    open.find((control) => control.dataset["variant"] === "primary") ??
    open[0] ??
    null
  );
}

export function firstOnPage(controls: readonly HTMLElement[]): HTMLElement | null {
  const open = controls.filter((control) => isEnabled(control));
  return (
    open.find((control) => control === document.activeElement) ??
    open.find((control) => control.closest("[data-pad-main]")) ??
    open[0] ??
    null
  );
}

export function neighbour(
  from: HTMLElement,
  controls: readonly HTMLElement[],
  heading: PadHeading
): HTMLElement | null {
  const others = controls.filter((control) => control !== from && isEnabled(control));
  const index = nearestBox(
    from.getBoundingClientRect(),
    others.map((control) => control.getBoundingClientRect()),
    heading
  );
  return index === null ? null : (others[index] ?? null);
}

export function afterInOrder(
  from: HTMLElement | null,
  controls: readonly HTMLElement[],
  by: 1 | -1
): HTMLElement | null {
  const open = controls.filter((control) => isEnabled(control) || control === from);
  const at = from ? open.indexOf(from) : -1;
  if (at === -1) return open.at(by === 1 ? 0 : -1) ?? null;
  return open[(at + by + open.length) % open.length] ?? null;
}

export function showFocus(control: HTMLElement | null): void {
  for (const shown of document.querySelectorAll(`[${FOCUS_ATTRIBUTE}]`))
    if (shown !== control) shown.removeAttribute(FOCUS_ATTRIBUTE);
  if (!control || control.hasAttribute(FOCUS_ATTRIBUTE)) return;
  control.setAttribute(FOCUS_ATTRIBUTE, "");
  control.focus({ preventScroll: true });
  control.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function announce(control: HTMLElement): void {
  control.dispatchEvent(new Event("input", { bubbles: true }));
  control.dispatchEvent(new Event("change", { bubbles: true }));
}

function turnOption(select: HTMLSelectElement, by: 1 | -1): void {
  const count = select.options.length;
  if (count === 0) return;
  select.selectedIndex = (select.selectedIndex + by + count) % count;
  announce(select);
}

export function adjust(control: HTMLElement, by: 1 | -1): boolean {
  if (control instanceof HTMLSelectElement) {
    turnOption(control, by);
    return true;
  }
  const slides =
    control instanceof HTMLInputElement &&
    (control.type === "range" || control.type === "number");
  if (!slides) return false;
  if (by === 1) control.stepUp();
  else control.stepDown();
  announce(control);
  return true;
}

export function activate(control: HTMLElement): void {
  if (!isEnabled(control)) return;
  if (control instanceof HTMLSelectElement) turnOption(control, 1);
  else control.click();
}

function dismiss(dialog: HTMLDialogElement): void {
  if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
}

export function goBack(root: HTMLElement, control: HTMLElement | null): void {
  if (pressHotkeyIn(root, ["Escape", "n"])) return;
  if (root instanceof HTMLDialogElement) {
    dismiss(root);
    return;
  }
  if (root.popover && root.isConnected) {
    root.hidePopover();
    return;
  }
  (control ?? root).dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
  );
}
