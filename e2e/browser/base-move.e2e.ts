import { test, expect, type Page } from "../support/padTest";
import { GameApp } from "../support/pages/game";

const LANDING = { x: 10, y: 5 };
const RECEIVER = { x: 12, y: 8 };

async function open(page: Page): Promise<GameApp> {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "base-move", seed: 5 });
  await app.pitch.waitForCameraToSettle();
  return app;
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) });
}

async function planJump(page: Page, app: GameApp): Promise<void> {
  const half = page.getByTestId("action-step-jump");
  await half.click();
  await expect(half).toHaveAttribute("data-active", "true");
  await app.pitch.clickSquare(LANDING);
  await expect(page.getByTestId("action-plan")).toContainText("Jump 2+");
}

const squareOf = (app: GameApp, ref: string) =>
  expect.poll(() => app.pitch.squareOf(ref), { timeout: 20_000 });

test("Play a turn: a prone player stands up and moves from the action menu", async ({ page }) => {
  const app = await open(page);
  await app.pitch.clickPlayer("team1:1");
  await expect(page.getByTestId("action-move-standup")).toBeVisible();
  await expect(page.getByTestId("action-standUp")).toHaveCount(0);
  await shot(page, "prone-menu");

  await page.getByTestId("action-move-standup").click();
  await expect
    .poll(async () => {
      const snapshot = await app.bridge.snapshot();
      return snapshot.activePlayer?.action;
    })
    .toBe("move");
  await squareOf(app, "team1:1").toEqual({ x: 4, y: 8 });
  await expect(page.getByTestId("action-step-move")).toBeVisible();
  await expect(page.getByTestId("action-step-standup")).toHaveCount(0);
  await shot(page, "stood-up");
});

test("Play a turn: a player jumps over a downed player from the action menu", async ({ page }) => {
  const app = await open(page);
  await app.pitch.clickPlayer("team1:0");
  await expect(page.getByTestId("action-move-jump")).toBeVisible();
  await shot(page, "standing-menu");
  await page.getByTestId("action-move-jump").click();
  await expect(page.getByTestId("action-step-jump")).toHaveAttribute(
    "data-active",
    "true"
  );
  await shot(page, "jump-targets");
});

test("Play a turn: a Blitz jumps, walks on and blocks", async ({ page }) => {
  const app = await open(page);
  await app.hud.declareAction("team1:0", "blitz");
  await shot(page, "blitz-steps");
  await planJump(page, app);
  await shot(page, "blitz-jump-planned");
  await app.pitch.clickPlayer("team2:1");
  await shot(page, "blitz-plan");
  await page.getByTestId("action-plan-go").click();
  await squareOf(app, "team1:0").toMatchObject({ x: 11 });
  await expect(page.getByTestId(/^block-/).first()).toBeVisible({
    timeout: 20_000,
  });
  await shot(page, "blitz-block");
});

test("Play a turn: a Pass jumps and then throws", async ({ page }) => {
  const app = await open(page);
  await app.hud.declareAction("team1:0", "pass");
  await planJump(page, app);
  await app.hud.selectActionStep("pass");
  await app.pitch.waitForCameraToSettle();
  await app.pitch.clickSquare(RECEIVER);
  await shot(page, "pass-plan");
  await page.getByTestId("action-plan-go").click();
  await squareOf(app, "team1:0").toEqual(LANDING);
  await expect
    .poll(
      async () => {
        const snapshot = await app.bridge.snapshot();
        return snapshot.ballPosition;
      },
      { timeout: 20_000 }
    )
    .toEqual(RECEIVER);
  await shot(page, "pass-thrown");
});
