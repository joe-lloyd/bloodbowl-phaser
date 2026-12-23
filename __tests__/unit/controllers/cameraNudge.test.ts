import { expect, it } from "vitest";
import { CameraController, type ScreenRect } from "../../../src/game/controllers/CameraController";
import type { CameraScene } from "../../../src/game/controllers/cameraPorts";
import { Lens, nothing, SCREEN } from "../../utils/cameraLens";

function matchCamera(zoom = 1) {
  const lens = new Lens();
  const hud: { panels: ScreenRect[] } = { panels: [] };
  const scene: CameraScene = {
    cameras: { main: lens },
    scale: { ...SCREEN, on: nothing, off: nothing },
    input: { on: nothing, off: nothing },
    eachFrame: () => nothing,
    time: { delayedCall: () => ({ remove: nothing }) },
    pixelRatio: () => 1,
  };
  const camera = new CameraController({
    scene,
    worldMidpoint: lens.centre,
    pitch: { getPixelPosition: (x, y) => ({ x, y }), getPointPosition: (x, y) => ({ x, y }) },
    world: { width: 5000, height: 5000 },
    dugoutPoints: [],
    hudRects: () => hud.panels,
    phone: () => false,
  });
  lens.zoom = zoom;
  lens.centerOn(500, 400);
  const show = (...panels: ScreenRect[]) => {
    hud.panels = panels;
    camera.refreshFraming();
  };
  return { camera, lens, show };
}

const tray = (top: number): ScreenRect => ({ left: 0, top, right: SCREEN.width, bottom: SCREEN.height });
const sidePanel = (left: number): ScreenRect => ({ left, top: 0, right: SCREEN.width, bottom: SCREEN.height });
const column = (x: number, ...ys: number[]) => ys.map((y) => ({ x, y }));
const row = (y: number, ...xs: number[]) => xs.map((x) => ({ x, y }));

it.each([
  { block: "on screen", squares: row(400, 400, 500, 600), zoom: 1, centre: { x: 500, y: 400 }, pans: 0 },
  { block: "half a pixel past the edge", squares: column(500, 751.5), zoom: 1, centre: { x: 500, y: 400 }, pans: 0 },
  { block: "one pixel past the edge", squares: column(500, 752), zoom: 1, centre: { x: 500, y: 449 }, pans: 1 },
  { block: "below", squares: column(500, 700, 800, 900), zoom: 1, centre: { x: 500, y: 597 }, pans: 1 },
  { block: "above", squares: column(500, 0, -100, -200), zoom: 1, centre: { x: 500, y: 58 }, pans: 1 },
  { block: "to the left", squares: row(400, 0, -100, -200), zoom: 1, centre: { x: 178, y: 400 }, pans: 1 },
  { block: "to the right", squares: row(400, 900, 1000, 1100), zoom: 1, centre: { x: 722, y: 400 }, pans: 1 },
  { block: "to the right, zoomed in", squares: row(400, 700, 800, 900), zoom: 2, centre: { x: 736, y: 400 }, pans: 1 },
  { block: "below, zoomed in", squares: column(500, 500, 600, 650), zoom: 2, centre: { x: 500, y: 511 }, pans: 1 },
  { block: "too tall, so only the blocker counts", squares: column(500, 900, 400, 0), zoom: 1, centre: { x: 500, y: 597 }, pans: 1 },
  { block: "too wide, so only the blocker counts", squares: row(400, 900, 400, 0), zoom: 1, centre: { x: 500, y: 400 }, pans: 0 },
])("moves the camera only as far as a block $block needs", ({ squares, zoom, centre, pans }) => {
  const { camera, lens } = matchCamera(zoom);
  camera.keepInView(squares);
  expect({ centre: lens.centre, pans: lens.pans }).toEqual({ centre, pans });
});

it("clears a block from under the dice tray once, then holds still while the tray grows and closes", () => {
  const { camera, lens, show } = matchCamera();
  camera.keepInView(column(500, 400, 450, 500));
  show(tray(500));
  expect({ centre: lens.centre, pans: lens.pans }).toEqual({ centre: { x: 500, y: 497 }, pans: 1 });
  show(tray(460));
  show();
  expect({ centre: lens.centre, pans: lens.pans }).toEqual({ centre: { x: 500, y: 497 }, pans: 1 });
});

it("does not re-centre on the follow-up while it is in view, and moves only as far as needed once it is not", () => {
  const { camera, lens, show } = matchCamera();
  camera.keepInView(column(500, 400, 450, 500));
  show(tray(500));
  show();
  camera.focusSquares(row(300, 500, 600, 700));
  expect(lens.pans).toBe(1);
  camera.focusSquares(row(300, 900, 1000));
  expect({ centre: lens.centre, pans: lens.pans }).toEqual({ centre: { x: 622, y: 497 }, pans: 2 });
});

it("aims the next move from where a running move will end", () => {
  const { camera, lens, show } = matchCamera();
  camera.keepInView(column(500, 400, 450, 500));
  lens.gliding = true;
  show(tray(500));
  show(tray(440));
  expect({ aimedAt: lens.aimedAt, pans: lens.pans }).toEqual({ aimedAt: { x: 500, y: 557 }, pans: 2 });
});

it.each([
  { hides: "only squares the player could reach", panel: tray(470), centre: { x: 500, y: 427.5 }, pans: 0 },
  { hides: "the acting player", panel: tray(400), centre: { x: 500, y: 497 }, pans: 1 },
])("when the dice tray hides $hides", ({ panel, centre, pans }) => {
  const { camera, lens, show } = matchCamera();
  camera.focusSquares(column(500, 400, 450, 500));
  lens.pans = 0;
  show(panel);
  expect({ centre: lens.centre, pans: lens.pans }).toEqual({ centre, pans });
});

it("keeps every reachable square clear of a panel that opens at the side", () => {
  const { camera, lens, show } = matchCamera();
  camera.focusSquares(row(400, 500, 600, 700));
  show(sidePanel(650));
  expect(lens.centre).toEqual({ x: 672, y: 377.5 });
});

it("moves for a block after the coach panned by hand, then leaves the next pan alone", () => {
  const { camera, lens, show } = matchCamera();
  camera.panBy(0, 300);
  camera.focusSquares(column(500, 400));
  expect(lens.centre).toEqual({ x: 500, y: 100 });
  camera.keepInView(column(500, 400, 450, 500));
  expect(lens.centre).toEqual({ x: 500, y: 197 });
  camera.panBy(0, 300);
  show(tray(300));
  expect(lens.centre).toEqual({ x: 500, y: -103 });
});

it.each([
  { panel: tray(500), offset: { x: 0, y: 0 } },
  { panel: tray(400), offset: { x: 0, y: -200 } },
  { panel: sidePanel(500), offset: { x: -250, y: 0 } },
])("shifts a followed ball only when a panel would cover it", ({ panel, offset }) => {
  const { camera, lens, show } = matchCamera();
  camera.follow({ x: 0, y: 0 });
  show(panel);
  expect(lens.offset).toEqual(offset);
});
