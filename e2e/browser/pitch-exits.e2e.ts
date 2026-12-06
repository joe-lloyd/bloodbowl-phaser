import { fixtureValue } from "../../src/testing/fixtureValue";
import { test, expect } from "@playwright/test";
import { GameApp } from "../support/pages/game";

test("a scenario reload during players' exits raises no page error", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "double-turnover-seeded", seed: 8 });
  await app.pitch.waitForCameraToSettle();
  await page.evaluate(() => {
    const scene = (
      globalThis as unknown as {
        game: {
          scene: { getScenes(active: boolean): Record<string, never>[] };
        };
      }
    ).game.scene
      .getScenes(true)
      .find((candidate) => "playerSprites" in candidate) as unknown as {
      gameService: {
        getState(): { activeTeamId: string };
        getTeam(id: string): {
          players: { status: string; gridPosition?: unknown }[];
        };
      };
      eventBus: { emit(name: string, data: unknown): void };
    };
    const players = scene.gameService
      .getTeam(scene.gameService.getState().activeTeamId)
      .players.filter((player) => player.gridPosition);
    for (const [i, status] of ["Removed", "KO", "Injured", "Dead"].entries()) {
      const player = players[i + 1];
      (player)!.status = status;
      delete (player)!.gridPosition;
      scene.eventBus.emit("playerStatusChanged", player);
    }
  });
  await page.waitForTimeout(300);
  await app.sandbox.coreScenarioSelect().selectOption("pickup-fumble-seeded");
  await app.sandbox.waitForScenarioLoaded();

  await page.waitForTimeout(3000);
  expect(errors).toEqual([]);
});

test("a knocked-out player is collected from the square the block pushed him to", async ({
  page,
}) => {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "block-injury-ko", seed: 69 });
  const [defenders] = await app.bridge.teams();
  const victim = fixtureValue(defenders.players[3]).id;
  await app.pitch.waitForCameraToSettle();
  await page.evaluate(`(() => {
    const scene = window.game.scene.getScenes(true)
      .find((candidate) => candidate.playerSprites);
    window.__pushedTo = scene.pitch.getPixelPosition(9, 7);
    const watch = () => {
      const patient = scene.dugouts.get("${defenders.id}")?.playerSprites.get("${victim}");
      if (patient?.visible) {
        window.__firstSeen = { x: patient.x, y: patient.y };
        return;
      }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  })()`);

  await app.hud.declareAction("team2:0", "block");
  await app.pitch.clickPlayer("team1:3");
  await app.hud.rollBlockDice();
  await app.hud.chooseBlockResult("pow");
  await app.pitch.clickSquare({ x: 9, y: 7 });

  await page.waitForFunction("window.__firstSeen !== undefined");
  const { firstSeen, pushedTo } = await page.evaluate<{
    firstSeen: { x: number; y: number };
    pushedTo: { x: number; y: number };
  }>("({ firstSeen: window.__firstSeen, pushedTo: window.__pushedTo })");
  expect(firstSeen.x).toBeCloseTo(pushedTo.x, 0);
  expect(firstSeen.y).toBeCloseTo(pushedTo.y, 0);
});
