import { expect, it } from "vitest";
import { matchCamera } from "../../utils/cameraLens";

const CLOSE = 800 / (12 * 35 * Math.SQRT2);

it("closes in on the marker and stays close while the marker moves about", () => {
  const { camera, lens } = matchCamera({ zoom: 0.6 });
  camera.holdClose();
  camera.trackCursor({ x: 2000, y: 1500 });
  expect({ zoom: lens.zoom, centre: lens.centre }).toEqual({
    zoom: CLOSE,
    centre: { x: 2000, y: 1500 },
  });
  camera.trackCursor({ x: 2050, y: 1525 });
  expect(lens.pans).toBe(1);
  camera.trackCursor({ x: 2500, y: 1525 });
  expect(lens.pans).toBe(2);
});

it("keeps the close-up when the game frames a player, a team or the whole pitch", () => {
  const { camera, lens } = matchCamera({ zoom: 0.6 });
  camera.holdClose();
  camera.trackCursor({ x: 500, y: 400 });
  camera.focusSquares([{ x: 900, y: 900 }]);
  camera.fitPoints([{ x: 100, y: 100 }, { x: 3000, y: 2000 }]);
  camera.handoff([], [{ x: 700, y: 700 }]);
  camera.overview();
  expect(lens.zoom).toBe(CLOSE);
});

it("keeps the zoom the coach chose with the triggers", () => {
  const { camera, lens } = matchCamera({ zoom: 0.6 });
  camera.holdClose();
  camera.trackCursor({ x: 500, y: 400 });
  camera.zoomOn({ x: 500, y: 400 }, 1.5);
  camera.release();
  camera.trackCursor({ x: 2500, y: 2400 });
  expect(lens.zoom).toBeCloseTo(CLOSE * 1.5);
});

it("goes back to framing the match once the controller is put down", () => {
  const { camera, lens } = matchCamera({ zoom: 0.6 });
  camera.holdClose();
  camera.trackCursor({ x: 500, y: 400 });
  camera.letGoOfZoom();
  camera.fitPoints([{ x: 0, y: 0 }, { x: 3000, y: 2000 }]);
  expect(lens.zoom).toBeLessThan(0.4);
});
