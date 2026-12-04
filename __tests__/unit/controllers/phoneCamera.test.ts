import { describe, expect, it } from "vitest";
import { CameraController } from "../../../src/game/controllers/CameraController";
import { gridPointToPixel } from "../../../src/game/elements/GridUtils";
import type { CameraScene } from "../../../src/game/controllers/cameraPorts";
import type { ScreenRect } from "../../../src/game/controllers/CameraController";

const LANDSCAPE = { width: 844, height: 390 };
const PORTRAIT = { width: 390, height: 844 };
const SMALLEST_TILE_PX = 20;
const TILE_PX = 70 * Math.SQRT1_2;
const ignore = () => undefined;
const at = (x: number, y: number) => {
  const p = gridPointToPixel(x, y);
  return { x: 2000 + p.x, y: 1000 + p.y };
};

function setup(size: { width: number; height: number }, phone = true) {
  let resized = ignore;
  const zooms: number[] = [];
  const camera = {
    zoom: 0.35,
    scrollX: 0,
    scrollY: 0,
    x: 0,
    y: 0,
    ...size,
    roundPixels: false,
    originX: 0.5,
    originY: 0.5,
    setBackgroundColor: () => undefined,
    setBounds: () => undefined,
    getBounds: () => ({ x: 0, y: 0, right: 5000, bottom: 3500 }),
    setZoom(zoom = 1) {
      camera.zoom = zoom;
      zooms.push(zoom);
    },
    centerOn(x: number, y: number) {
      camera.scrollX = x - camera.width / 2;
      camera.scrollY = y - camera.height / 2;
    },
    pan(x: number, y: number) {
      camera.centerOn(x, y);
    },
    zoomTo(zoom: number) {
      camera.setZoom(zoom);
    },
    once: () => undefined,
    off: () => undefined,
    setFollowOffset(x = 0, y = 0) {
      camera.offset = { x, y };
    },
    following: false,
    offset: { x: 0, y: 0 },
    startFollow() {
      camera.following = true;
    },
    stopFollow() {
      camera.following = false;
    },
    shake: () => undefined,
    panEffect: { isRunning: false, reset: () => undefined },
    zoomEffect: { isRunning: false, reset: () => undefined },
  };
  const scale = {
    ...size,
    on: (...[event, handler, context]: Parameters<CameraScene["scale"]["on"]>) => {
      if (event === "resize")
        resized = () => {
          Reflect.apply(handler, context, []);
        };
    },
    off: () => undefined,
  };
  const hud: ScreenRect[] = [{ left: 0, top: 0, right: size.width, bottom: 84 }];
  const controller = new CameraController({
    scene: {
      events: { on: () => undefined, off: () => undefined },
      cameras: { main: camera },
      scale,
      time: { delayedCall: () => ({ remove: () => undefined }) },
      input: {
        on: () => undefined,
        off: () => undefined,
      },
    },
    pitch: { getPointPosition: at, getPixelPosition: (x, y) => at(x + 0.5, y + 0.5) },
    world: { width: 5000, height: 3500 },
    dugoutPoints: [at(0, -4), at(21, 15)],
    hudRects: () => hud,
    phone: () => phone,
  });
  return {
    camera,
    controller,
    zooms,
    hud,
    turn: (next: { width: number; height: number }) => {
      Object.assign(scale, next);
      Object.assign(camera, next);
      resized();
    },
    coachZooms: (zoom: number) => {
      controller.zoomAt(size.width / 2, size.height / 2, zoom / camera.zoom);
    },
  };
}

type Rig = ReturnType<typeof setup>;

function onScreen(camera: Rig["camera"], p: { x: number; y: number }) {
  return {
    x: camera.width / 2 + (p.x - camera.scrollX - camera.width / 2) * camera.zoom,
    y: camera.height / 2 + (p.y - camera.scrollY - camera.height / 2) * camera.zoom,
  };
}

function middleOf(squares: { x: number; y: number }[]) {
  const points = squares.map((square) => at(square.x + 0.5, square.y + 0.5));
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) - 70 + Math.max(...ys) + 25) / 2,
  };
}

function fitted(hud: ScreenRect[], squares: { x: number; y: number }[]) {
  const rig = setup(LANDSCAPE);
  rig.hud.push(...hud);
  rig.controller.fitSquares(squares);
  return rig;
}

const ball = { x: 2400, y: 1300 };

const kick = () => {
  const rig = setup(LANDSCAPE);
  rig.controller.overview();
  rig.controller.follow(ball);
  return rig;
};

const diceBox = (size: { width: number; height: number }): ScreenRect => ({
  left: 0,
  top: size.height - 235,
  right: size.width,
  bottom: size.height,
});

const band = (width: number) => ({ left: 0, top: 0, right: width, bottom: 80 });

const squares = [
  [{ x: 8, y: 5 }, { x: 9, y: 5 }],
  [{ x: 0, y: 0 }, { x: 19, y: 10 }],
  [{ x: 14, y: 3 }],
  [{ x: 3, y: 8 }, { x: 12, y: 2 }],
];

function playRolls(size: typeof LANDSCAPE, phone: boolean) {
  const camera = setup(size, phone);
  camera.controller.fitSquares([{ x: 8, y: 5 }, { x: 9, y: 5 }]);
  camera.zooms.length = 0;
  for (const group of squares) {
    camera.hud.push(diceBox(size));
    camera.controller.refreshFraming();
    camera.controller.focusSquares(group);
    camera.controller.fitSquares(group);
    camera.controller.handoff(group, group.slice(0, 1));
    camera.hud.pop();
    camera.controller.refreshFraming();
  }
  return camera;
}

describe("the camera on a phone, through a run of rolls", () => {
  for (const size of [LANDSCAPE, PORTRAIT]) {
    it(`never makes a square smaller than 20px tall at ${String(size.width)}`, () => {
      const { zooms, camera } = playRolls(size, true);
      const smallest = Math.min(camera.zoom, ...zooms) * TILE_PX;
      expect(smallest).toBeGreaterThanOrEqual(SMALLEST_TILE_PX - 0.01);
    });

    it(`zooms out at most once and never bounces back at ${String(size.width)}`, () => {
      const { zooms } = playRolls(size, true);
      const changes = zooms.filter((zoom, i) => i > 0 && zoom !== zooms[i - 1]);
      expect(changes.length).toBeLessThanOrEqual(1);
    });
  }

  it("is what the dice box used to break: the desktop rules shrink a square under 5px", () => {
    const { zooms } = playRolls(LANDSCAPE, false);
    expect(Math.min(...zooms) * TILE_PX).toBeLessThan(5);
  });

  it("keeps the zoom the coach pinched to", () => {
    const { controller, camera, coachZooms } = setup(LANDSCAPE);
    coachZooms(0.9);
    const pinched = camera.zoom;
    controller.release();
    controller.fitSquares([{ x: 0, y: 0 }, { x: 19, y: 10 }]);
    controller.handoff([{ x: 0, y: 0 }], [{ x: 19, y: 10 }]);
    controller.overview();
    controller.focusSquares([{ x: 4, y: 4 }]);
    expect(camera.zoom).toBe(pinched);
    controller.reset();
    expect(camera.zoom).toBeLessThan(0.4);
  });

  it("shows the whole pitch again after the phone turns", () => {
    const { controller, camera, turn } = setup(LANDSCAPE);
    controller.overview();
    turn(PORTRAIT);
    const left = camera.scrollX + camera.width / 2 - camera.width / (2 * camera.zoom);
    const corner = gridPointToPixel(0, 11).x + 2000;
    expect(left).toBeLessThanOrEqual(corner);
  });

  it("frames the action again when the phone turns during a zoom", () => {
    const { controller, camera, turn } = setup(LANDSCAPE);
    controller.focusSquares([{ x: 16, y: 5 }]);
    camera.zoomEffect.isRunning = true;
    camera.zoomEffect.reset = () => {
      camera.zoomEffect.isRunning = false;
    };
    turn(PORTRAIT);
    const at = gridPointToPixel(16.5, 5.5);
    const centre = camera.scrollX + camera.width / 2;
    expect(Math.abs(at.x + 2000 - centre) * camera.zoom).toBeLessThan(150);
  });

  it("keeps the same spot in the middle when the phone turns in play", () => {
    const { camera, turn, coachZooms } = setup(LANDSCAPE);
    coachZooms(0.6);
    const before = camera.scrollX + camera.width / 2;
    turn(PORTRAIT);
    expect(camera.scrollX + camera.width / 2).toBeCloseTo(before);
  });

  describe("framing a tapped player between the rails", () => {
    const sideways = {
      size: LANDSCAPE,
      waiting: [
        band(844),
        { left: 8, top: 8, right: 107, bottom: 52 },
        { left: 704, top: 8, right: 836, bottom: 52 },
        { left: 724, top: 338, right: 836, bottom: 382 },
        { left: 332, top: 346, right: 512, bottom: 382 },
      ],
      selected: [
        band(844),
        { left: 8, top: 8, right: 107, bottom: 52 },
        { left: 704, top: 8, right: 836, bottom: 52 },
        { left: 8, top: 322, right: 156, bottom: 382 },
        { left: 724, top: 186, right: 836, bottom: 382 },
        { left: 318, top: 346, right: 526, bottom: 382 },
      ],
    };
    const upright = {
      size: PORTRAIT,
      waiting: [
        band(390),
        { left: 8, top: 88, right: 107, bottom: 132 },
        { left: 250, top: 88, right: 382, bottom: 132 },
        { left: 270, top: 736, right: 382, bottom: 780 },
        { left: 105, top: 800, right: 285, bottom: 836 },
      ],
      selected: [
        band(390),
        { left: 8, top: 88, right: 107, bottom: 132 },
        { left: 250, top: 88, right: 382, bottom: 132 },
        { left: 8, top: 720, right: 156, bottom: 780 },
        { left: 270, top: 584, right: 382, bottom: 780 },
        { left: 91, top: 800, right: 299, bottom: 836 },
      ],
    };
    const player = { x: 7, y: 9 };
    const onScreen = (camera: ReturnType<typeof setup>["camera"]) => {
      const p = at(player.x + 0.5, player.y + 0.5);
      return {
        x: camera.width / 2 + (p.x - camera.scrollX - camera.width / 2) * camera.zoom,
        y: camera.height / 2 + (p.y - camera.scrollY - camera.height / 2) * camera.zoom,
      };
    };
    const framed = (size: typeof LANDSCAPE, hud: ScreenRect[]) => {
      const rig = setup(size);
      rig.hud.splice(0, rig.hud.length, ...hud);
      rig.controller.focusSquares([player]);
      return rig;
    };

    for (const { size, selected } of [sideways, upright]) {
      it(`puts the player in the middle column, clear of every panel, at ${String(size.width)}`, () => {
        const { camera } = framed(size, selected);
        const spot = onScreen(camera);
        expect(spot.x).toBeCloseTo(size.width / 2);
        const z = camera.zoom;
        const covered = selected.filter(
          (panel) =>
            spot.x + 50 * z > panel.left &&
            spot.x - 50 * z < panel.right &&
            spot.y + 25 * z > panel.top &&
            spot.y - 70 * z < panel.bottom
        );
        expect(covered).toEqual([]);
      });
    }

    it("lands where it would have if the panels that open on selection had been there all along", () => {
      const settled = onScreen(framed(PORTRAIT, upright.selected).camera);
      const rig = framed(PORTRAIT, upright.waiting);
      rig.camera.zoomEffect.isRunning = true;
      rig.hud.splice(0, rig.hud.length, ...upright.selected);
      rig.controller.refreshFraming();
      const spot = onScreen(rig.camera);
      expect(spot.x).toBeCloseTo(settled.x);
      expect(spot.y).toBeCloseTo(settled.y);
    });
  });

  describe("framing a team beside the setup panel", () => {
    const setupPanel = { left: 616, top: 80, right: 836, bottom: 378 };
    const openBeside = { x: (24 + 592) / 2, y: (108 + 366) / 2 };
    const openWithout = { x: (24 + 820) / 2, y: (108 + 366) / 2 };
    const team = [
      { x: 2, y: 8 },
      { x: 14, y: 2 },
      { x: 8, y: 5 },
    ];
    const wide = [
      { x: 19, y: 0 },
      { x: 0, y: 10 },
      { x: 10, y: 5 },
    ];

    it("uses the open side of the screen, so the whole team stays clear of the panel", () => {
      const { camera } = fitted([setupPanel], team);
      const z = camera.zoom;
      const spots = team.map((square) => onScreen(camera, at(square.x + 0.5, square.y + 0.5)).x);
      expect(Math.min(...spots) - 50 * z).toBeGreaterThanOrEqual(0);
      expect(Math.max(...spots) + 50 * z).toBeLessThanOrEqual(setupPanel.left);
    });

    it("keeps a frame on the team's middle when the panel opens during the glide", () => {
      const rig = fitted([], wide);
      rig.camera.panEffect.isRunning = true;
      rig.hud.push(setupPanel);
      rig.controller.refreshFraming();
      const middle = onScreen(rig.camera, middleOf(wide));
      expect(middle.x).toBeCloseTo(openBeside.x);
      expect(middle.y).toBeCloseTo(openBeside.y);
    });

    it("re-aims when the panel closes during the glide", () => {
      const rig = fitted([setupPanel], team);
      rig.camera.panEffect.isRunning = true;
      rig.hud.pop();
      rig.controller.refreshFraming();
      const middle = onScreen(rig.camera, middleOf(team));
      expect(middle.x).toBeCloseTo(openWithout.x);
      expect(middle.y).toBeCloseTo(openWithout.y);
    });

    it("stays put when the panel closes after the camera has arrived", () => {
      const rig = fitted([setupPanel], team);
      const arrived = onScreen(rig.camera, middleOf(team));
      rig.hud.pop();
      rig.controller.refreshFraming();
      expect(onScreen(rig.camera, middleOf(team))).toEqual(arrived);
    });
  });

  describe("following a kicked ball", () => {
    it("keeps on it while the HUD changes", () => {
      const { controller, camera, hud } = kick();
      hud.push({ left: 0, top: 290, right: 844, bottom: 390 });
      controller.refreshFraming();
      expect(camera.following).toBe(true);
    });

    it("keeps on it when the phone turns, in the new middle", () => {
      const { controller, camera, turn } = kick();
      turn(PORTRAIT);
      controller.refreshFraming();
      expect(camera.following).toBe(true);
      expect(camera.offset.x).toBeCloseTo(0);
      turn(LANDSCAPE);
      expect(camera.following).toBe(true);
    });

    it("stops for an overview, which then owns the next turn of the phone", () => {
      const { controller, camera, turn, zooms } = kick();
      controller.overview();
      expect(camera.following).toBe(false);
      turn(PORTRAIT);
      expect(camera.zoom).toBe(zooms.at(-1));
      expect(camera.zoom * TILE_PX).toBeLessThan(SMALLEST_TILE_PX);
    });

    it("lets go for good once the coach takes the camera", () => {
      const { controller, camera, turn } = kick();
      controller.panBy(40, 0);
      turn(PORTRAIT);
      expect(camera.following).toBe(false);
    });
  });
});
