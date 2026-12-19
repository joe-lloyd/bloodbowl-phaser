import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { useMatchFullscreen } from "../../src/ui/components/hud/fullscreen";

const screen = vi.hoisted(() => {
  const state: { element: Element | null; tapping: boolean; requests: number } = {
    element: null,
    tapping: false,
    requests: 0,
  };
  const changed = () => document.dispatchEvent(new Event("fullscreenchange"));
  vi.stubGlobal("matchMedia", (media: string) => ({ media, matches: true }));
  Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => "Mozilla/5.0 (Linux; Android 14)" });
  Object.defineProperty(document, "fullscreenEnabled", { configurable: true, get: () => true });
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => state.element });
  document.documentElement.requestFullscreen = () => {
    state.requests++;
    if (!state.tapping) return Promise.reject(new TypeError("Permissions check failed"));
    state.element = document.documentElement;
    changed();
    return Promise.resolve();
  };
  document.exitFullscreen = () => {
    state.element = null;
    changed();
    return Promise.resolve();
  };
  return {
    state,
    tap: () => {
      state.tapping = true;
      document.body.dispatchEvent(new Event("pointerup", { bubbles: true }));
      state.tapping = false;
    },
    swipeBarsBack: () => {
      state.element = null;
      changed();
    },
  };
});

function Match() {
  useMatchFullscreen();
  return null;
}

describe("match full screen on an installed Android app", () => {
  it("enters on the first tap after a reload and leaves the bars alone once the player swipes them back", async () => {
    const root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(<Match />);
    });
    expect(screen.state.element).toBeNull();

    screen.tap();
    expect(screen.state.element).toBe(document.documentElement);

    screen.swipeBarsBack();
    screen.tap();
    screen.tap();

    expect(screen.state.element).toBeNull();
    expect(screen.state.requests).toBe(2);
    act(() => {
      root.unmount();
    });
  });
});
