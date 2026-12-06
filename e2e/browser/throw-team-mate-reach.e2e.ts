import { test, expect } from "@playwright/test";
import { GameApp } from "../support/pages/game";

const THROWER = "team1:0";
const MATE = "team1:3";
const NEXT_TO_MATE = { x: 12, y: 5 };
const AIM = { x: 15, y: 5 };

test("Throw Team-mate is declared with nobody adjacent, then the Ogre walks up and throws", async ({
  page,
}) => {
  const app = new GameApp(page);
  await app.sandbox.open({
    scenario: "ttm-move-then-throw",
    seed: 1,
    outcome: "thrown-after-move",
  });
  await app.pitch.waitForCameraToSettle();

  await app.pitch.clickPlayer(THROWER);
  await expect(app.hud.actionMenu()).toBeVisible();
  await expect(app.hud.actionButton("throwTeamMate")).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath("menu.png") });
  await app.hud.actionButton("throwTeamMate").click();
  await app.hud.rollNegatraitIfAsked(THROWER);
  await expect
    .poll(async () => {
      const snapshot = await app.bridge.snapshot();
      return snapshot.activePlayer?.action;
    })
    .toBe("throwTeamMate");

  await app.pitch.clickSquare(NEXT_TO_MATE);
  await app.pitch.clickSquare(NEXT_TO_MATE);
  await expect
    .poll(() => app.pitch.squareOf(THROWER), { timeout: 20_000 })
    .toEqual(NEXT_TO_MATE);
  await page.screenshot({ path: test.info().outputPath("moved.png") });

  await app.pitch.clickPlayer(MATE);
  await expect(page.getByTestId("action-step-throw")).toHaveAttribute(
    "data-active",
    "true"
  );
  await app.pitch.hoverSquare(AIM);
  await page.screenshot({ path: test.info().outputPath("aim.png") });
  await app.pitch.clickSquare(AIM);

  await expect(page.getByText(/^Throw Team-mate \(Ogre Blocker #1\)/)).toBeVisible({
    timeout: 20_000,
  });
  await page.screenshot({ path: test.info().outputPath("thrown.png") });
});

test("a Prone team-mate can be picked and thrown, and cannot land on their feet", async ({
  page,
}) => {
  const app = new GameApp(page);
  await app.sandbox.open({
    scenario: "ttm-prone-mate",
    seed: 1,
    outcome: "falls-over-without-a-roll",
  });
  await app.pitch.waitForCameraToSettle();
  await app.hud.declareAction(THROWER, "throwTeamMate");

  await app.pitch.clickPlayer(MATE);
  await expect(page.getByTestId("action-step-throw")).toHaveAttribute(
    "data-active",
    "true"
  );
  await app.pitch.clickSquare({ x: 14, y: 5 });

  await expect(page.getByText(/^Throw Team-mate \(Ogre Blocker #1\)/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(/thrown while down/)).toBeVisible({
    timeout: 20_000,
  });
  await page.screenshot({ path: test.info().outputPath("prone-thrown.png") });
});
