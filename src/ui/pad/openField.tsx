import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { caretToEnd, type TypedField } from "./fields";
import { PadKeyboard } from "./PadKeyboard";
import { PadOptions } from "./PadOptions";
import { whenPadSleeps } from "./padStore";

function openFor(field: HTMLElement, dialog: (close: () => void) => ReactNode): void {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    stopWatching();
    root.unmount();
    host.remove();
    field.focus({ preventScroll: true });
    caretToEnd(field);
  };
  const stopWatching = whenPadSleeps(close);
  root.render(dialog(close));
}

export function openKeyboard(field: TypedField): void {
  openFor(field, (close) => <PadKeyboard field={field} onClose={close} />);
}

export function openOptions(select: HTMLSelectElement): void {
  openFor(select, (close) => <PadOptions select={select} onClose={close} />);
}
