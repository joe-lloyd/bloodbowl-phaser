import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

export function mountInto(): { container: HTMLDivElement; root: Root } {
  const container = document.createElement("div");
  document.body.append(container);
  return { container, root: createRoot(container) };
}

export function unmountFrom(
  container: HTMLDivElement,
  root: Root
): Promise<void> {
  act(() => {
    root.unmount();
  });
  container.remove();
  return Promise.resolve();
}
