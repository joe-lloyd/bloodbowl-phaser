import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { TypedField } from "./fields";
import { PadKeyboard } from "./PadKeyboard";
import { PadOptions } from "./PadOptions";

function openFor(field: HTMLElement, dialog: (close: () => void) => ReactNode): void {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  root.render(
    dialog(() => {
      root.unmount();
      host.remove();
      field.focus({ preventScroll: true });
    })
  );
}

export function openKeyboard(field: TypedField): void {
  openFor(field, (close) => <PadKeyboard field={field} onClose={close} />);
}

export function openOptions(select: HTMLSelectElement): void {
  openFor(select, (close) => <PadOptions select={select} onClose={close} />);
}
