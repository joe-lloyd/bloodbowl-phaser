import { expect, it } from "vitest";
import { CameraController, type ScreenRect } from "../../../src/game/controllers/CameraController";
import type { CameraScene } from "../../../src/game/controllers/cameraPorts";
import { Lens, nothing, SCREEN } from "../../utils/cameraLens";

function matchCamera({ zoom = 1, phone = false } = {}) {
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
    pitch: { getPixelPosition: (x, y) => ({ x, y }), getPointPosition: (x, y) => ({ x: x * 50, y: y * 50 }) },
    world: { width: 5000, height: 5000 },
    dugoutPoints: [],
    hudRects: () => hud.panels,
    phone: () => phone,
  });
  lens.zoom = zoom;
  lens.centerOn(500, 400);
  const show = (...panels: ScreenRect[]) => {
    hud.panels = panels;
    camera.refreshFraming();
  };
  return { camera, lens, hud, show };
}

const tray = (top: number): ScreenRect => ({ left: 0, top, right: SCREEN.width, bottom: SCREEN.height });
const topPanel = (bottom: number): ScreenRect => ({ left: 0, top: 0, right: SCREEN.width, bottom });
const leftPanel = (right: number): ScreenRect => ({ left: 0, top: 0, right, bottom: SCREEN.height });
const sidePanel = (left: number): ScreenRect => ({ left, top: 0, right: SCREEN.width, bottom: SCREEN.height });
const column = (x: number, ...ys: number[]) => ys.map((y) => ({ x, y }));
const row = (y: number, ...xs: number[]) => xs.map((x) => ({ x, y }));

it.each([
  { block: "on screen", squares: row(400, 400, 500, 600), zoom: 1, centre: { x: 500, y: 400 }, pans: 0 },
  { block: "with nobody left on the pitch", squares: [], zoom: 1, centre: { x: 500, y: 400 }, pans: 0 },
  { block: "half a pixel past the edge", squares: column(500, 751.5), zoom: 1, centre: { x: 500, y: 400 }, pans: 0 },
  { block: "one pixel past the edge", squares: column(500, 752), zoom: 1, centre: { x: 500, y: 449 }, pans: 1 },
  { block: "below", squares: column(500, 700, 800, 900), zoom: 1, centre: { x: 500, y: 597 }, pans: 1 },
  { block: "above", squares: column(500, 0, -100, -200), zoom: 1, centre: { x: 500, y: 58 }, pans: 1 },
  { block: "to the left", squares: row(400, 0, -100, -200), zoom: 1, centre: { x: 178, y: 400 }, pans: 1 },
  { block: "to the right", squares: row(400, 900, 1000, 1100), zoom: 1, centre: { x: 722, y: 400 }, pans: 1 },
  { block: "to the right, zoomed in", squares: row(400, 700, 800, 900), zoom: 2, centre: { x: 736, y: 400 }, pans: 1 },
  { block: "just past the edge, zoomed in", squares: column(500, 563.75), zoom: 2, centre: { x: 500, y: 424.75 }, pans: 1 },
  { block: "to the left, zoomed in", squares: row(400, 300, 200, 100), zoom: 2, centre: { x: 264, y: 400 }, pans: 1 },
  { block: "above, zoomed in", squares: column(500, 300, 200, 150), zoom: 2, centre: { x: 500, y: 244 }, pans: 1 },
  { block: "below, zoomed in", squares: column(500, 500, 600, 650), zoom: 2, centre: { x: 500, y: 511 }, pans: 1 },
  { block: "too tall, so only the blocker counts", squares: column(500, 900, 400, 0), zoom: 1, centre: { x: 500, y: 597 }, pans: 1 },
  { block: "too wide, so only the blocker counts", squares: row(400, 900, 400, 0), zoom: 1, centre: { x: 500, y: 400 }, pans: 0 },
])("moves the camera only as far as a block $block needs", ({ squares, zoom, centre, pans }) => {
  const { camera, lens } = matchCamera({ zoom });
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

it("lets a running move finish when it already ends clear of the tray, and re-aims it when it does not", () => {
  const { camera, lens, show } = matchCamera();
  camera.keepInView(column(500, 400, 450, 500));
  lens.gliding = true;
  show(tray(500));
  show(tray(460));
  camera.focusSquares(column(500, 400));
  camera.keepInView(column(500, 400));
  expect({ aimedAt: lens.aimedAt, pans: lens.pans, moving: lens.panEffect.isRunning }).toEqual({
    aimedAt: { x: 500, y: 497 },
    pans: 1,
    moving: true,
  });
  camera.keepInView(column(500, 400, 450, 500));
  show(tray(400));
  expect({ aimedAt: lens.aimedAt, pans: lens.pans }).toEqual({ aimedAt: { x: 500, y: 597 }, pans: 2 });
});

it("re-aims a running move to a player when the tray opens, but not for a few pixels", () => {
  const { camera, lens, show } = matchCamera();
  lens.gliding = true;
  camera.focusSquares(column(500, 400));
  show(tray(792));
  expect({ aimedAt: lens.aimedAt, pans: lens.pans }).toEqual({ aimedAt: { x: 500, y: 377.5 }, pans: 1 });
  show(tray(500));
  expect({ aimedAt: lens.aimedAt, pans: lens.pans }).toEqual({ aimedAt: { x: 500, y: 527.5 }, pans: 2 });
});

it("leaves the overview alone when the tray opens, and a visible block does not interrupt the way there", () => {
  const { camera, lens, show } = matchCamera();
  lens.gliding = true;
  camera.overview();
  show(tray(500));
  camera.keepInView(column(500, 400));
  expect({ pans: lens.pans, moving: lens.panEffect.isRunning }).toEqual({ pans: 1, moving: true });
});

const WIDE = row(400, 137, 863);
const TALL = column(500, 100, 658);
const across = (squares: { x: number; y: number }[], x: number, y: number) =>
  squares.map((square) => ({ x: square.x + x, y: square.y + y }));

it.each([
  { next: "64 pixels away", from: column(500, 400), by: [64, 0], zoom: 1, centre: { x: 500, y: 377.5 } },
  { next: "65 pixels across", from: column(500, 400), by: [65, 0], zoom: 1, centre: { x: 565, y: 377.5 } },
  { next: "65 pixels down", from: column(500, 400), by: [0, 65], zoom: 1, centre: { x: 500, y: 442.5 } },
  { next: "40 pixels away, which zoom makes 80", from: column(500, 400), by: [40, 0], zoom: 2, centre: { x: 540, y: 377.5 } },
  { next: "near, but its reach runs off the side", from: WIDE, by: [64, 0], zoom: 1, centre: { x: 564, y: 377.5 } },
  { next: "near, but its reach runs off the bottom", from: TALL, by: [0, 50], zoom: 1, centre: { x: 500, y: 406.5 } },
] as const)("centres on the next player only when it is far or hidden: $next", ({ from, by, zoom, centre }) => {
  const { camera, lens } = matchCamera({ zoom });
  camera.focusSquares([...from]);
  camera.focusSquares(across([...from], by[0], by[1]));
  expect(lens.centre).toEqual(centre);
});

it("keeps the newest player clear of the tray, even when the camera did not move for them", () => {
  const { camera, lens, show } = matchCamera();
  camera.focusSquares(column(500, 400));
  camera.focusSquares(column(500, 460));
  expect(lens.centre).toEqual({ x: 500, y: 377.5 });
  show(tray(500));
  expect(lens.centre).toEqual({ x: 500, y: 457 });
});

it("stays put when a side panel closes, and re-centres when the window is resized", () => {
  const { camera, lens, hud, show } = matchCamera();
  hud.panels = [sidePanel(650)];
  camera.focusSquares(row(400, 500, 600, 700));
  expect(lens.centre).toEqual({ x: 775, y: 377.5 });
  show();
  expect(lens.centre).toEqual({ x: 775, y: 377.5 });
  camera.refreshFraming("resize");
  expect(lens.centre).toEqual({ x: 600, y: 377.5 });
});

it("on a phone, stays while the player is visible and centres them above the tray when it opens", () => {
  const { camera, lens, show } = matchCamera({ zoom: 0.5, phone: true });
  camera.focusSquares(column(500, 400));
  camera.focusSquares(column(700, 400));
  expect(lens.centre).toEqual({ x: 500, y: 377.5 });
  show(tray(400));
  expect(lens.centre).toEqual({ x: 700, y: 777.5 });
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
  lens.gliding = true;
  camera.keepInView(column(500, 900));
  camera.panBy(0, 10);
  expect(lens.panEffect.isRunning).toBe(false);
});

it.each([
  { panel: tray(500), offset: { x: 0, y: 0 } },
  { panel: tray(400), offset: { x: 0, y: -200 } },
  { panel: sidePanel(500), offset: { x: -250, y: 0 } },
  { panel: leftPanel(500), offset: { x: 250, y: 0 } },
  { panel: topPanel(400), offset: { x: 0, y: 200 } },
])("shifts a followed ball only when a panel would cover it", ({ panel, offset }) => {
  const { camera, lens, show } = matchCamera();
  camera.follow({ x: 0, y: 0 });
  show(panel);
  expect(lens.offset).toEqual(offset);
});
