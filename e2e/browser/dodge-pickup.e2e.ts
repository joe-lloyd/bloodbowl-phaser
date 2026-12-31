import { expect, test } from "@playwright/test";
import { GameApp } from "../support/pages/game";

test.use({
  viewport: { width: 360, height: 780 },
  hasTouch: true,
  isMobile: true,
  contextOptions: { reducedMotion: "no-preference" },
});

test("Play a turn: dodge onto the ball, re-roll the pickup and carry it another square", async ({ page }) => {
  const app = new GameApp(page);
  const ball = { x: 15, y: 3 };
  await app.sandbox.open({ scenario: "dodge-reroll", seed: 8 });
  await page.evaluate((square) => {
    const save = globalThis.__rustMatch?.capture();
    if (!save) throw new Error("Missing practice match");
    save.snapshot.ballPosition = square;
    save.teams[0].rerolls = 1;
    save.computer = { computerTeamId: save.teams[1].id, difficulty: "standard" };
    localStorage.setItem("bloodbowl_local_match_save", JSON.stringify(save));
  }, ball);
  await page.goto("/play/computer");
  await app.pitch.waitForCanvas();
  await app.pitch.waitForCameraToSettle();
  await app.hud.declareAction("team1:0", "move");
  await app.pitch.clickSquare(ball);
  await page.getByTestId("action-plan-go").tap();
  await page.getByTestId("reroll-use-skill").tap();
  await expect(app.hud.rerollDialog()).toContainText(/failed the pickup/i);
  const runner = await app.bridge.resolveRef("team1:0");
  const position = () => page.evaluate((id) => {
    const pose = globalThis.__rustMatch?.host.playerPose(id);
    return { x: pose?.[2], y: pose?.[3] };
  }, runner);
  await expect.poll(position).toEqual(ball);
  await page.getByTestId("reroll-use-team").tap();
  await expect(app.hud.rerollDialog()).toBeHidden();
  await page.evaluate(() => globalThis.__rustMatch?.host.settled(false));
  const next = { x: 14, y: 3 };
  await app.pitch.clickSquare(next);
  await page.getByTestId("action-plan-go").tap();
  await expect.poll(position).toEqual(next);
  const snapshot = await app.bridge.snapshot();
  expect(snapshot.ballPosition).toEqual(next);
});
