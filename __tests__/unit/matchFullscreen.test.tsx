import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { CareerSound } from "../../src/ui/career/Stage";
import { useMatchFullscreen } from "../../src/ui/components/hud/fullscreen";

const screen = vi.hoisted(() => {
  const state: { element: Element | null; tapping: boolean; requests: number } = {
    element: null,
    tapping: false,
    requests: 0,
  };
  const changed = () => document.dispatchEvent(new Event("fullscreenchange"));
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => "Mozilla/5.0 (Linux; Android 14)" });
  Object.defineProperties(document, {
    fullscreenEnabled: { configurable: true, get: () => true },
    fullscreenElement: { configurable: true, get: () => state.element },
  });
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
    press: (button: HTMLElement) => {
      state.tapping = true;
      button.click();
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
  it("enters on the first tap after a reload and leaves the bars alone once the player swipes them back", () => {
    const root = createRoot(document.createElement("div"));
    act(() => {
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

  it("offers full screen in the career settings once the bars are back, and drops the offer once pressed", () => {
    screen.state.element = document.documentElement;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => {
      root.render(<CareerSound chapter={0} />);
    });
    const offer = () => host.querySelector<HTMLButtonElement>(":scope #cw-mixer button");
    expect(offer()).toBeNull();

    act(() => {
      screen.swipeBarsBack();
    });
    expect(offer()?.textContent).toBe("Full screen");

    act(() => {
      screen.press(fixtureValue(offer()));
    });
    expect(screen.state.element).toBe(document.documentElement);
    expect(offer()).toBeNull();
    act(() => {
      root.unmount();
    });
  });
});
