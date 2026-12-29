import { createRoot } from "react-dom/client";
import type { TypedField } from "./fields";
import { PadKeyboard } from "./PadKeyboard";

export function openKeyboard(field: TypedField): void {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    root.unmount();
    host.remove();
    field.focus({ preventScroll: true });
  };
  root.render(<PadKeyboard field={field} onClose={close} />);
}
