import { test, expect, type Page } from "@playwright/test";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { cameraState } from "../support/camera";
import { GameApp } from "../support/pages/game";
import { PITCH_SCENE } from "../support/pitchScene";

test.use({ contextOptions: { reducedMotion: "no-preference" } });

const ATTACKER = { x: 10, y: 7 };
const DEFENDER = { x: 11, y: 7 };

async function centreOf(page: Page) {
  const { centre } = await cameraState(page);
  return centre;
}

test("Play a turn: a block stays clear of the dice tray and the coach can pan while the dice wait", async ({ page }) => {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "block-injury-casualty", seed: 102 });
  await app.pitch.waitForCameraToSettle();
  await app.hud.declareAction("team1:3", "block");
  await app.pitch.clickPlayer("team2:0");
  await expect(app.hud.blockDiceDialog()).toBeVisible();

  const { zoom, centre } = await cameraState(page);
  const { y } = await app.pitch.viewportPoint(DEFENDER);
  const downToTheEdge = (fixtureValue(page.viewportSize()).height - 100 - y) / zoom;
  await page.keyboard.down("w");
  await expect
    .poll(async () => {
      const now = await centreOf(page);
      return centre.y - now.y;
    })
    .toBeGreaterThan(downToTheEdge);
  await page.keyboard.up("w");
  await app.hud.rollBlockDice();
  const tray = page.getByTestId("dice-tray");
  await expect(tray).toHaveAttribute("data-dice", "landed");
  await app.pitch.waitForCameraToSettle();
  await page.screenshot({ path: test.info().outputPath("block-above-tray.png") });

  const trayTop = await tray.evaluate((element) => element.getBoundingClientRect().top);
  for (const square of [ATTACKER, DEFENDER]) {
    const shown = await app.pitch.viewportPoint(square);
    expect(shown.y).toBeLessThan(trayTop);
  }
  expect(await page.evaluate(`(${PITCH_SCENE}).sys.isPaused()`)).toBe(true);

  const before = await centreOf(page);
  await page.keyboard.down("ArrowRight");
  await expect
    .poll(async () => {
      const now = await centreOf(page);
      return now.x - before.x;
    })
    .toBeGreaterThan(100);
  await page.keyboard.up("ArrowRight");
  await page.screenshot({ path: test.info().outputPath("panned.png") });
  expect(await page.evaluate(`(${PITCH_SCENE}).sys.isPaused()`)).toBe(true);
});
