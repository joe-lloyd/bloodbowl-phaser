import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import gutterSewerMeta from "../../public/venues/gutter-sewer/meta.json";
import gutterStreetMeta from "../../public/venues/gutter-street/meta.json";
import { parseStadiumMeta } from "../../src/boundary/stadium";
import { ISO, gridPointToPixel } from "../../src/game/elements/GridUtils";
import { pitchExitRoute } from "../../src/game/presentation/sidelineRoutes";
import { dugoutGateX } from "../../src/game/presentation/venueSidelines";
import { PITCH_LAYOUTS, type PitchLayout } from "../../src/game/variants/pitchLayouts";

const toBoard = ({ x, y }: { x: number; y: number }) => {
  const u = x / ISO.gx.x;
  const v = y / ISO.gx.y;
  return { x: (u + v) / 2, y: (v - u) / 2 };
};

function hitsTerrain(layout: PitchLayout, route: { x: number; y: number }[]): boolean {
  const points = route.map((point) => toBoard(point));
  return points.slice(1).some((to, i) => {
    const from = points[i] ?? to;
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * 40);
    let previous = from;
    for (let step = 1; step <= steps; step++) {
      const at = {
        x: from.x + ((to.x - from.x) * step) / steps,
        y: from.y + ((to.y - from.y) * step) / steps,
      };
      const square = { x: Math.floor(at.x), y: Math.floor(at.y) };
      if (layout.obstacles.some((o) => o.x === square.x && o.y === square.y)) return true;
      const over = layout.barricades.some(
        (b) =>
          Math.min(previous.x, at.x) < b.afterColumn + 1 &&
          Math.max(previous.x, at.x) >= b.afterColumn + 1 &&
          at.y >= b.rows.min &&
          at.y <= b.rows.max + 1
      );
      if (over) return true;
      previous = at;
    }
    return false;
  });
}

function benches(venue: "gutter-street" | "gutter-sewer", raw: unknown) {
  const { dugouts } = parseStadiumMeta(raw);
  if (!("home" in dugouts)) throw new Error("Gutter Bowl has two dugouts");
  const rows = PITCH_LAYOUTS[venue].rows;
  return [
    { venue, side: "home", gateX: dugoutGateX(dugouts.home), boxRow: -2 },
    { venue, side: "away", gateX: dugoutGateX(dugouts.away), boxRow: rows + 2 },
  ];
}

function standableSquare(layout: PitchLayout) {
  return fc
    .record({ x: fc.integer({ min: 0, max: layout.cols - 1 }), y: fc.integer({ min: 0, max: layout.rows - 1 }) })
    .filter((s) => layout.obstacles.every((o) => o.x !== s.x || o.y !== s.y));
}

const gutters = [...benches("gutter-street", gutterStreetMeta), ...benches("gutter-sewer", gutterSewerMeta)];

describe("stretcher crews leaving a Gutter Bowl pitch", () => {
  it.each(gutters)("walk around the $venue stalls, pits and barricades to the $side dugout", async ({ venue, gateX, boxRow }) => {
    const layout = PITCH_LAYOUTS[venue];
    const box = gridPointToPixel(gateX + 3, boxRow);
    const free = standableSquare(layout);
    await fc.assert(
      fc.property(free, (square) => {
        const route = pitchExitRoute(gridPointToPixel(square.x + 0.5, square.y + 0.5), box, {
          rows: layout.rows,
          project: gridPointToPixel,
          gateX,
          terrain: layout,
        });
        expect(hitsTerrain(layout, route)).toBe(false);
      }),
      { numRuns: 200 }
    );
  });
});
