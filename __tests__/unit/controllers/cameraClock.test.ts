import { EventEmitter } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { CameraController } from "../../../src/game/controllers/CameraController";
import { eachFrame, moveCameraWhilePaused, pauseWithKeysHeld } from "../../../src/game/controllers/cameraClock";
import { setPitchSpeed } from "../../../src/game/presentation/pitchSpeed";
import { Lens, nothing, SCREEN } from "../../utils/cameraLens";

const KEYS = vi.hoisted(() => ({ A: 65, LEFT: 37, D: 68, RIGHT: 39, W: 87, UP: 38, S: 83, DOWN: 40 }));

vi.mock("phaser", () => ({
  default: {
    Core: { Events: { STEP: "step" } },
    Scenes: { Events: { SHUTDOWN: "shutdown" } },
    Input: { Keyboard: { KeyCodes: KEYS } },
  },
}));

afterEach(() => {
  setPitchSpeed(1);
  vi.unstubAllGlobals();
});

function cameraMove() {
  const played = {
    ms: 0,
    update: (_time: number, deltaMs: number) => {
      played.ms += deltaMs;
    },
  };
  return played;
}

function runningScene() {
  const main = { scrollX: 0, scrollY: 0, zoom: 1, panEffect: cameraMove(), zoomEffect: cameraMove() };
  const status = { active: false, paused: true };
  const gameEvents = new EventEmitter();
  const scene = {
    sys: { isActive: () => status.active, isPaused: () => status.paused },
    game: { events: gameEvents, loop: { time: 0 } },
    events: new EventEmitter(),
    cameras: { main },
  };
  const step = (deltaMs: number) => gameEvents.emit("step", 0, deltaMs);
  return { scene, main, status, step };
}

it.each([
  { speed: 1, heldBack: 0 },
  { speed: 0.25, heldBack: 750 },
  { speed: 0, heldBack: 1000 },
])("gives a camera move the time the pitch holds back at speed $speed", ({ speed, heldBack }) => {
  const { scene, main, step } = runningScene();
  moveCameraWhilePaused(scene, nothing);
  setPitchSpeed(speed);
  step(600);
  step(400);
  expect([main.panEffect.ms, main.zoomEffect.ms]).toEqual([heldBack, heldBack]);
});

it("redraws a paused pitch only on frames where the camera moved, and stops with the scene", () => {
  const { scene, main, step } = runningScene();
  let redraws = 0;
  moveCameraWhilePaused(scene, () => {
    redraws++;
  });
  const redrawsAfter = (change: Partial<typeof main>) => {
    Object.assign(main, change);
    const before = redraws;
    step(16);
    return redraws - before;
  };
  expect([
    redrawsAfter({ scrollX: 30, scrollY: 40 }),
    redrawsAfter({}),
    redrawsAfter({ scrollX: 30.05 }),
    redrawsAfter({ scrollX: 30.1 }),
    redrawsAfter({ scrollY: 41 }),
    redrawsAfter({ zoom: 2 }),
    redrawsAfter({}),
  ]).toEqual([1, 0, 0, 1, 1, 1, 0]);
  scene.events.emit("shutdown");
  expect(redrawsAfter({ scrollX: 500 })).toBe(0);
});

it.each([
  { active: true, paused: false, frames: 1 },
  { active: false, paused: true, frames: 1 },
  { active: false, paused: false, frames: 0 },
])("runs $frames frames for a scene that is active $active and paused $paused", ({ active, paused, frames }) => {
  const { scene, status, step } = runningScene();
  Object.assign(status, { active, paused });
  const seen: number[] = [];
  eachFrame(scene, (deltaMs) => {
    seen.push(deltaMs);
  });
  step(16);
  expect(seen).toHaveLength(frames);
});

it.each([
  { keys: ["D"], zoom: 1, moved: { x: 900, y: 0 } },
  { keys: ["LEFT"], zoom: 2, moved: { x: -450, y: 0 } },
  { keys: ["W"], zoom: 1, moved: { x: 0, y: -900 } },
  { keys: ["DOWN"], zoom: 1, moved: { x: 0, y: 900 } },
  { keys: ["W", "D"], zoom: 1, moved: { x: 636.4, y: -636.4 } },
  { keys: ["A", "D"], zoom: 1, moved: { x: 0, y: 0 } },
] satisfies { keys: (keyof typeof KEYS)[]; zoom: number; moved: { x: number; y: number } }[])(
  "pans $moved.x, $moved.y in a second of $keys while the pitch is frozen, until the camera is destroyed",
  ({ keys, zoom, moved }) => {
    vi.stubGlobal("document", { activeElement: null });
    vi.stubGlobal("HTMLElement", EventTarget);
    const { scene, step } = runningScene();
    const lens = new Lens();
    const held = new Set(keys.map((key) => KEYS[key]));
    const bound = new Set<number>();
    const camera = new CameraController({
      scene: {
        cameras: { main: lens },
        scale: { ...SCREEN, on: nothing, off: nothing },
        input: {
          on: nothing,
          off: nothing,
          keyboard: {
            addKey: (code) => {
              bound.add(code);
              return { isDown: held.has(code) };
            },
            removeKey: (code) => bound.delete(code),
          },
        },
        eachFrame: (frame) => eachFrame(scene, frame),
        time: { delayedCall: () => ({ remove: nothing }) },
        pixelRatio: () => 1,
      },
      worldMidpoint: lens.centre,
      pitch: { getPixelPosition: (x, y) => ({ x, y }), getPointPosition: (x, y) => ({ x, y }) },
      world: { width: 5000, height: 5000 },
      dugoutPoints: [],
      phone: () => false,
    });
    lens.zoom = zoom;
    lens.centerOn(500, 400);
    setPitchSpeed(0);
    step(1000);
    const panned = { x: expect.closeTo(500 + moved.x, 1), y: expect.closeTo(400 + moved.y, 1) };
    expect(lens.centre).toEqual(panned);
    camera.destroy();
    step(1000);
    expect({ centre: lens.centre, bound: [...bound] }).toEqual({ centre: panned, bound: [] });
  }
);

it("keeps held keys down through the pause that would release them", () => {
  const keys = [{ isDown: true }, { isDown: false }];
  const paused: boolean[] = [];
  const pause = () => {
    paused.push(true);
    for (const key of keys) key.isDown = false;
  };
  pauseWithKeysHeld({ sys: { pause }, input: { keyboard: { keys } } });
  expect({ keys, paused }).toEqual({ keys: [{ isDown: true }, { isDown: false }], paused: [true] });
  pauseWithKeysHeld({ sys: { pause }, input: { keyboard: null } });
  expect(paused).toEqual([true, true]);
});
