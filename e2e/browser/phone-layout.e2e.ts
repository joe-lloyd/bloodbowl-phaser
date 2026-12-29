import { fixtureValue } from "../../src/testing/fixtureValue";
import { test, expect, type Page } from "../support/padTest";
import { cameraState } from "../support/camera";
import { GameApp } from "../support/pages/game";

test.use({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
});

interface Point {
  x: number;
  y: number;
}

type TouchEventType = "touchStart" | "touchMove" | "touchEnd" | "touchCancel";

async function touches(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: TouchEventType, points: (Point & { id?: number })[]) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i })),
    });
  return {
    async press(at: Point) {
      await send("touchStart", [at]);
    },
    async release() {
      await send("touchEnd", []);
    },

    async drag(path: Point[]) {
      await send("touchStart", [fixtureValue(path[0])]);
      for (let i = 1; i < path.length; i++) {
        for (let k = 1; k <= 4; k++) {
          const a = path[i - 1];
          const b = path[i];
          await send("touchMove", [
            { x: fixtureValue(a).x + ((fixtureValue(b).x - fixtureValue(a).x) * k) / 4, y: fixtureValue(a).y + ((fixtureValue(b).y - fixtureValue(a).y) * k) / 4 },
          ]);
        }
      }
    },
    end: () => send("touchEnd", []),
    async spread(centre: Point, from: number, to: number) {
      const at = (half: number) => [
        { x: centre.x - half, y: centre.y, id: 1 },
        { x: centre.x + half, y: centre.y, id: 2 },
      ];
      await send("touchStart", at(from));
      for (let k = 1; k <= 8; k++)
        await send("touchMove", at(from + ((to - from) * k) / 8));
      await send("touchEnd", []);
    },
  };
}

async function openScenario(page: Page, scenario: string) {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario, seed: 1 });
  await app.pitch.waitForCameraToSettle();
  return app;
}

async function tapSquare(page: Page, app: GameApp, square: Point) {
  const at = await app.pitch.viewportPoint(square);
  await page.touchscreen.tap(at.x, at.y);
}

test("Play on a phone: the match plays on in both orientations", async ({ page }) => {
  const app = await openScenario(page, "near-corner-blitz");
  await page.setViewportSize({ width: 390, height: 844 });
  await app.pitch.waitForCameraToSettle();
  await tapSquare(page, app, await app.pitch.squareOf("team1:0"));
  await expect(page.getByTestId("player-chip")).toBeVisible();
  const menu = fixtureValue(
    await page.getByTestId("player-action-menu").boundingBox()
  );
  expect(menu.x + menu.width).toBeLessThanOrEqual(390);
  expect(menu.y + menu.height).toBeLessThanOrEqual(844);
  await page.getByTestId("end-turn").tap();
  await expect(page.getByText("Hold to end the turn")).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByTestId("player-chip")).toBeVisible();
  await expect
    .poll(() => app.pitch.canvasSize())
    .toEqual({ width: 844, height: 390 });
});

test("Play on a phone: a tap selects, a tap plans, Go walks", async ({
  page,
}) => {
  const app = await openScenario(page, "near-corner-blitz");
  const start = await app.pitch.squareOf("team1:0");
  await expect(page.getByTestId("move-hint")).toHaveText(
    "Your turn · tap a player"
  );

  await tapSquare(page, app, start);
  await expect(page.getByTestId("player-chip")).toBeVisible();
  await app.pitch.waitForCameraToSettle();
  const {zoom} = await cameraState(page);
  await expect(page.getByTestId("action-move")).toBeVisible();

  await page.getByTestId("player-chip").tap();
  await expect(page.getByTestId("player-card")).toBeVisible();
  await page.getByTestId("player-chip").tap();
  await expect(page.getByTestId("player-card")).toBeHidden();
  await app.pitch.waitForCameraToSettle();
  const cameraNow = await cameraState(page);
  expect(cameraNow.zoom).toBe(zoom);

  const target = { x: start.x + 2, y: start.y };
  await tapSquare(page, app, target);
  await expect(page.getByTestId("action-plan")).toContainText("2 sq");

  expect(await app.pitch.squareOf("team1:0")).toEqual(start);
  await page.getByTestId("action-plan-go").tap();
  await expect
    .poll(() => app.pitch.squareOf("team1:0"), { timeout: 10_000 })
    .toEqual(target);
  await expect(page.getByTestId("action-plan")).toBeHidden();
});
test("Play on a phone: holding End Turn ends the turn", async ({ page }) => {
  const app = await openScenario(page, "near-corner-blitz");
  const startSnapshot = await app.bridge.snapshot();
  const first = startSnapshot.activeTeamId;
  const button = page.getByTestId("end-turn");
  await button.tap();
  await expect(page.getByText("Hold to end the turn")).toBeVisible();
  const afterTap = await app.bridge.snapshot();
  expect(afterTap.activeTeamId).toBe(first);

  const box = fixtureValue((await button.boundingBox()));
  const finger = await touches(page);
  await finger.press({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await expect
    .poll(async () => {
      const snapshot = await app.bridge.snapshot();
      return snapshot.activeTeamId;
    })
    .not.toBe(first);
  await finger.release();
});

test("Play on a phone: a pass aims on the first tap and throws on Go", async ({
  page,
}) => {
  const app = await openScenario(page, "throw-marked-receiver");
  const thrower = await app.pitch.squareOf("team1:0");
  const receiver = await app.pitch.squareOf("team1:1");
  await tapSquare(page, app, thrower);
  await page.getByTestId("action-pass").tap();
  await page.getByTestId("action-step-pass").tap();
  await app.pitch.waitForCameraToSettle();

  await tapSquare(page, app, receiver);
  const plan = page.getByTestId("action-plan");
  await expect(plan).toContainText("Short Pass");
  await page.getByTestId("action-step-move").tap();
  await expect(plan).toContainText("Short Pass");
  await page.getByTestId("action-step-pass").tap();
  await app.pitch.waitForCameraToSettle();

  await expect(plan).toContainText("Catch");
  const beforeGo = await app.bridge.snapshot();
  expect(beforeGo.ballPosition).toEqual(thrower);

  await page.getByTestId("action-plan-go").tap();

  await page.getByRole("button", { name: "Decline" }).tap();
  await expect
    .poll(
      async () => {
        const snapshot = await app.bridge.snapshot();
        return snapshot.ballPosition;
      },
      { timeout: 10_000 }
    )
    .not.toEqual(thrower);
});

test("Play on a phone: the coin toss, setup and kick-off work by touch", async ({ page }) => {
  const app = new GameApp(page);
  await page.goto("/sand-box?scenario=setup-coinflip&seed=1");
  await app.pitch.waitForCanvas();
  await page.getByRole("button", { name: /flip coin/i }).tap();
  await page.getByRole("button", { name: "RECEIVE" }).tap();

  for (const side of ["Setup Defense", "Setup Offense"]) {
    await expect(page.getByText(side)).toBeVisible();
    await page.getByRole("button", { name: "LOAD" }).tap();
    await page.getByRole("button", { name: /CONFIRM SETUP/ }).tap();
  }
  await expect(page.getByTestId("move-hint")).toHaveText(
    "Tap your kicker, then a square in their half"
  );
  const snapshot = await app.bridge.snapshot();
  const kickingTeam = fixtureValue(snapshot.teams.find((team) =>
    team.players.some((p) => p.position && p.position.x < 10)
  ));
  const kicker = fixtureValue(kickingTeam.players.find((p) => p.position));
  await tapSquare(page, app, fixtureValue(kicker.position));
  await expect(page.getByTestId("phone-notice")).toContainText(
    "Kicker Selected"
  );
  await tapSquare(page, app, { x: 15, y: 5 });
  await page
    .getByRole("button", { name: "ROLL KICK-OFF" })
    .tap({ timeout: 20_000 });
  await expect
    .poll(
      async () => {
        const snapshot = await app.bridge.snapshot();
        return snapshot.phase;
      },
      { timeout: 20_000 }
    )
    .toBe("PLAY");
});
