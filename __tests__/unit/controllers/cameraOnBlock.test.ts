import { expect, it } from "vitest";
import { HeadlessGame } from "../../../src/headless/HeadlessGame";
import { followMatchWithCamera } from "../../../src/scenes/matchCamera";
import { matchCamera } from "../../utils/cameraLens";
import { blockScenario, declareFirstBlock } from "../../utils/pitchGame";

it.each([
  { view: "the push square is off the screen", x: 374, centre: { x: 462, y: 400 } },
  { view: "both players and the push square are on the screen", x: 500, centre: { x: 500, y: 400 } },
])("frames a real block when $view", async ({ x, centre }) => {
  const game = new HeadlessGame({
    scenario: blockScenario("block-in-view", "Block in view", [{ playerIndex: 0, x: 10, y: 5 }]),
    seed: 1,
  });
  const { eventBus, gameService, teams } = game.ctx;
  const { camera, lens } = matchCamera({ squarePx: 70 });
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
  await declareFirstBlock(game);
  expect(lens.centre).toEqual(centre);
});
