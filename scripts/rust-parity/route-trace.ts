import { gridPointToPixel, pixelToGrid } from "../../src/game/elements/GridUtils";
import { detour, segmentClear } from "../../src/game/presentation/pitchDetour";
import { pitchExitRoute, walkingSteps } from "../../src/game/presentation/sidelineRoutes";
import { PITCH_LAYOUTS } from "../../src/game/variants/pitchLayouts";

interface Point { x: number; y: number }

const told = (points: readonly Point[] | null) =>
  points?.map(({ x, y }) => `${x.toFixed(2)} ${y.toFixed(2)}`);
const street = PITCH_LAYOUTS["gutter-street"];
const from = { x: 3.5, y: 3.5 };
const to = { x: 11.5, y: 3.5 };
console.log("detour", segmentClear(street, from, to), told(detour(street, from, to)));
const over = { x: 9.5, y: 7.5 };
const wall = { x: 13.5, y: 7.5 };
console.log("barricade", segmentClear(street, over, wall), told(detour(street, over, wall)));

const stadium = PITCH_LAYOUTS.stadium;
for (const gateX of [undefined, 8]) {
  const route = pitchExitRoute(gridPointToPixel(9.5, 4.5), gridPointToPixel(6, -1.5), {
    rows: stadium.rows, project: gridPointToPixel, terrain: stadium, ...(gateX !== undefined && { gateX }),
  });
  console.log("exit", String(gateX), told(route), walkingSteps(route).length, pixelToGrid(route[1]?.x ?? 0, route[1]?.y ?? 0));
}
