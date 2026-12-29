import { controlsIn, isShown } from "./controls";

export interface Place {
  readonly kind: "popup" | "dialog" | "screen" | "commands";
  readonly root: HTMLElement;
  readonly controls: readonly HTMLElement[];
}

const POPUPS = "[role=menu], [role=listbox], [popover], [data-pad-popup]";
const DIALOGS =
  "dialog[open], [role=dialog], [role=alertdialog], [data-hotkey-scope], [data-pad-region]";
const ON_PITCH = "[data-pad-pitch]";
const COMMANDS = `[data-pad-commands], ${ON_PITCH}`;

export const HOLD_BUTTON = "[data-pad-hold]";
export const MENU_BUTTON = "[data-pad-menu]";

const shown = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter((element) =>
    isShown(element)
  );

function lastWithControls(
  kind: Place["kind"],
  selector: string
): Place | null {
  for (const root of shown(selector).reverse()) {
    const controls = root.matches(ON_PITCH) ? [] : controlsIn(root);
    if (controls.length > 0) return { kind, root, controls };
  }
  return null;
}

export function openPlace(): Place | null {
  return lastWithControls("popup", POPUPS) ?? lastWithControls("dialog", DIALOGS);
}

export function wholeScreen(): Place | null {
  const root = document.querySelector<HTMLElement>("#react-root");
  return root && { kind: "screen", root, controls: controlsIn(root) };
}

export function commandPlace(): Place | null {
  const roots = shown(COMMANDS);
  const controls = roots
    .flatMap((root) => controlsIn(root))
    .filter((control) => !control.matches(HOLD_BUTTON));
  const [root] = roots;
  return root && controls.length > 0 ? { kind: "commands", root, controls } : null;
}

const scrolls = (element: HTMLElement) =>
  element.scrollHeight > element.clientHeight + 1 &&
  /auto|scroll/.test(getComputedStyle(element).overflowY);

export function scrollerOf(start: HTMLElement): HTMLElement | null {
  for (let at: HTMLElement | null = start; at; at = at.parentElement)
    if (scrolls(at)) return at;
  return null;
}
