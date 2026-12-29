import { test, expect, type Page } from "../support/padTest";
import { GameApp } from "../support/pages/game";
import type { Square } from "../support/pages/pitch";

test.use({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
});

async function tap(page: Page, app: GameApp, square: Square): Promise<void> {
  const at = await app.pitch.viewportPoint(square);
  await page.touchscreen.tap(at.x, at.y);
}

async function tapPlayer(page: Page, app: GameApp, ref: string): Promise<void> {
  await tap(page, app, await app.pitch.squareOf(ref));
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) });
}

const drawn = (app: GameApp, layer: string) =>
  expect.poll(async () => {
    const layers = await app.bridge.pitchLayers();
    return layers.includes(layer);
  });

test("Play a turn on a phone: plan a walk and a Throw Team-mate, see the arrow, then Go", async ({ page }) => {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "ttm-move-then-throw", seed: 1, outcome: "thrown-after-move" });
  await app.pitch.waitForCameraToSettle();
  const start = await app.pitch.squareOf("team1:0");

  await tapPlayer(page, app, "team1:0");
  await app.hud.actionButton("throwTeamMate").click();
  await app.hud.rollNegatraitIfAsked("team1:0");
  await tap(page, app, { x: 12, y: 5 });
  await tapPlayer(page, app, "team1:3");
  await expect(page.getByTestId("action-step-throw")).toHaveAttribute("data-active", "true");
  await app.pitch.waitForCameraToSettle();
  await tap(page, app, { x: 15, y: 5 });

  await drawn(app, "pass_line").toBe(true);
  await drawn(app, "path_line").toBe(true);
  await expect(page.getByTestId("action-plan")).toContainText("Quick Pass");
  expect(await app.pitch.squareOf("team1:0")).toEqual(start);
  await shot(page, "ttm-planned");

  await page.getByTestId("action-plan-go").click();
  await expect(page.getByText(/^Throw Team-mate \(Ogre Blocker #1\)/).first()).toBeVisible({ timeout: 20_000 });
  expect(await app.pitch.squareOf("team1:0")).toEqual({ x: 12, y: 5 });
  await shot(page, "ttm-thrown");
});

test("Play a turn on a phone: plan a run, Jump and Pass, and the whole turn stays drawn", async ({ page }) => {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "jump-then-pass", seed: 1 });
  await app.pitch.waitForCameraToSettle();

  await tapPlayer(page, app, "team1:0");
  await app.hud.actionButton("pass").click();
  await app.hud.rollNegatraitIfAsked("team1:0");
  await tap(page, app, { x: 6, y: 5 });
  await page.getByTestId("action-step-jump").click();
  await tap(page, app, { x: 8, y: 5 });
  await tap(page, app, { x: 11, y: 6 });
  await app.hud.selectActionStep("pass");

  await drawn(app, "path_line").toBe(true);
  await app.pitch.waitForCameraToSettle();
  await shot(page, "pass-step");
  await tapPlayer(page, app, "team1:1");

  await drawn(app, "pass_line").toBe(true);
  await drawn(app, "path_line").toBe(true);
  await expect(page.getByTestId("action-plan")).toContainText("Catch");
  expect(await app.pitch.squareOf("team1:0")).toEqual({ x: 4, y: 5 });
  await shot(page, "pass-planned");
});
