import { afterEach, expect, it, vi } from "vitest";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { followMatchWithCamera } from "../../../src/scenes/matchCamera";
import { matchCamera } from "../../utils/cameraLens";
import { blockScenario, declareFirstBlock } from "../../utils/pitchGame";

afterEach(() => {
  vi.unstubAllGlobals();
});

async function blockSeenFrom(x: number, view: { phone: boolean; zoom: number }) {
  const game = new HeadlessGame({
    scenario: blockScenario("block-in-view", "Block in view", [{ playerIndex: 0, x: 10, y: 5 }]),
    seed: 1,
  });
  const { eventBus, gameService, teams } = game.ctx;
  const { camera, lens } = matchCamera({ ...view, squarePx: 70 });
  followMatchWithCamera({
    subscribe: (event, handler) => {
      eventBus.on(event, handler);
    },
    cameraController: camera,
    gameService,
    teams,
    playerSprites: new Map(),
    ballSprite: null,
    dugouts: new Map(),
    isSetupActive: false,
    pitch: { getPixelPosition: (px, py) => ({ x: px, y: py }), getPointPosition: (px, py) => ({ x: px, y: py }) },
    gameplayController: { currentActionMode: null, selectedPlayerId: null, waypoints: [] },
  });
  lens.centerOn(x, 400);
  camera.panBy(0, 0);
  await declareFirstBlock(game);
  return lens.centre;
}

it("makes room for the push square when a block is rolled", async () => {
  expect(await blockSeenFrom(374, { phone: false, zoom: 1 })).toEqual({ x: 462, y: 400 });
});

it("centres a phone on the two players when a block is rolled, even after a pan by hand", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  expect(await blockSeenFrom(374, { phone: true, zoom: 0.5 })).toEqual({ x: 735, y: 327.5 });
});
