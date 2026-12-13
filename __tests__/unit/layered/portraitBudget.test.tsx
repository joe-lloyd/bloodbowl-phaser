import { readFileSync, statSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { classicPalette, LAYER_FILE, parseLayeredModels, type LayeredModel } from "../../../src/boundary/layeredArt";
import manifest from "../../../src/game/presentation/spriteManifest.json";
import { PlayerPortrait } from "../../../src/ui/components/common/PlayerPortrait";

const PORTRAIT_BUDGET = 150_000;
const HOVER_BUDGETS = { motion: 3_000_000, "hero-motion": 8_500_000 } as const;
const LAYERED = parseLayeredModels(manifest);
const positions: Record<string, Record<string, string>> = manifest.positions;

function portraitBytes(model: string, body: string, layer: string): number {
  const base = `public/sprites/bloodbowl/${model}/layered/${body}/portrait/${layer}`;
  return statSync(`${base}${LAYER_FILE}`).size;
}

function heaviestLook(model: string, art: LayeredModel, body: string): number {
  const layers = art.layered.bodies[body] ?? [];
  const optionBytes = art.layered.options.slice(1).map(([name, , values]) =>
    Math.max(0, ...values.map(([value]) => {
      const layer = `${name}.${value}`;
      if (!layers.includes(layer)) return 0;
      const shade = layers.includes(`${layer}~shade`) ? portraitBytes(model, body, `${layer}~shade`) : 0;
      return portraitBytes(model, body, layer) + shade;
    }))
  );
  return optionBytes.reduce((sum, bytes) => sum + bytes, portraitBytes(model, body, "base"));
}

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
  it("keeps every model's heaviest portrait look under the budget", () => {
    const over = [...LAYERED].flatMap(([model, art]) =>
      Object.keys(art.layered.bodies)
        .map((body) => ({ look: `${model}/${body}`, bytes: heaviestLook(model, art, body) }))
        .filter(({ bytes }) => bytes > PORTRAIT_BUDGET)
        .map(({ look, bytes }) => `${look}: ${String(Math.round(bytes / 1000))} KB`)
    );
    expect(over).toEqual([]);
  });

  it.each(Object.entries(HOVER_BUDGETS))("keeps every smooth player's %s download under its budget", (file, budget) => {
    const over = [...LAYERED]
      .filter(([, art]) => classicPalette(art) === null)
      .flatMap(([model, art]) =>
        Object.keys(art.layered.bodies)
          .map((body) => ({ look: `${model}/${body}`, bytes: portraitBytes(model, body, file) }))
          .filter(({ bytes }) => bytes > budget)
          .map(({ look, bytes }) => `${look}: ${String(Math.round(bytes / 1000))} KB`)
      );
    expect(over).toEqual([]);
  });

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
