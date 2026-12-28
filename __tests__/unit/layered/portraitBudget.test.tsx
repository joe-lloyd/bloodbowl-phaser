import { readFileSync, statSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseLayeredModels } from "../../../src/boundary/layeredArt";
import manifest from "../../../src/game/presentation/spriteManifest.json";
import { PlayerPortrait } from "../../../src/ui/components/common/PlayerPortrait";

const PORTRAIT_BUDGET = 150_000;
const LAYERED = parseLayeredModels(manifest);
const positions: Record<string, Record<string, string>> = manifest.positions;

function layeredPosition(): { roster: string; position: string } {
  for (const [roster, byPosition] of Object.entries(positions)) {
    for (const [position, model] of Object.entries(byPosition)) {
      if ((LAYERED.get(model)?.layered.options[0]?.[2].length ?? 0) > 1) return { roster, position };
    }
  }
  throw new Error("no layered position with look options");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("portrait download size", () => {
  it("draws a team page portrait from the idle-only portrait files", async () => {
    const requested: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      requested.push(url);
      return Promise.resolve(new Response(readFileSync(`public${url}`)));
    });
    const { roster, position } = layeredPosition();
    const root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(<PlayerPortrait rosterName={roster} positionName={position} colors={{ primary: 0x8b1a1a, secondary: 0xe8e0c8 }} />);
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(requested.length).toBeGreaterThan(0);
    });
    act(() => {
      root.unmount();
    });
    const bytes = requested.reduce((sum, url) => sum + statSync(`public${url}`).size, 0);
    expect(requested.filter((url) => !url.includes("/portrait/"))).toEqual([]);
    expect(bytes).toBeLessThan(PORTRAIT_BUDGET);
  });
});
