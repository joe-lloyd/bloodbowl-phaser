import { fixtureValue } from "../../src/testing/fixtureValue";
import { test, expect, type Page } from "@playwright/test";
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
    async hold(at: Point, ms: number) {
      await send("touchStart", [at]);
      await page.waitForTimeout(ms);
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

test("the match plays on in both orientations", async ({ page }) => {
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
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByTestId("player-chip")).toBeVisible();
  await expect
    .poll(() => app.pitch.canvasSize())
    .toEqual({ width: 844, height: 390 });
});

test("a tap selects, a tap plans, Go walks", async ({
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

test("a drag from the player draws a route under a magnifier", async ({
  page,
}) => {
  const app = await openScenario(page, "near-corner-blitz");
  const start = await app.pitch.squareOf("team1:0");
  await tapSquare(page, app, start);
  await app.pitch.waitForCameraToSettle();
  const route = [
    start,
    { x: start.x + 1, y: start.y },
    { x: start.x + 2, y: start.y },
    { x: start.x + 3, y: start.y - 1 },
  ];
  const points = [];
  for (const square of route)
    points.push(await app.pitch.viewportPoint(square));

  const finger = await touches(page);
  await finger.drag(points);
  await expect(page.getByTestId("route-loupe")).toBeVisible();
  await finger.end();
  await expect(page.getByTestId("route-loupe")).toBeHidden();
  await expect(page.getByTestId("action-plan")).toContainText("3 sq");

  await finger.drag([fixtureValue(points[3]), fixtureValue(points[1])]);
  await finger.end();
  await expect(page.getByTestId("action-plan")).toContainText("1 sq");
  await page.getByTestId("action-plan-clear").tap();
  await expect(page.getByTestId("action-plan")).toBeHidden();
  await expect(page.getByTestId("move-hint")).toHaveText(
    "Tap a square or drag a route"
  );
});

test("press and hold shows the player card, a tap puts it away", async ({
  page,
}) => {
  const app = await openScenario(page, "near-corner-blitz");
  const square = await app.pitch.squareOf("team1:0");
  const finger = await touches(page);
  await finger.hold(await app.pitch.viewportPoint(square), 700);
  await expect(page.getByTestId("player-card")).toBeVisible();
  await expect(page.getByTestId("player-card")).toContainText("No skills");

  await expect(page.getByTestId("player-chip")).toBeHidden();
  await page.touchscreen.tap(420, 380);
  await expect(page.getByTestId("player-card")).toBeHidden();
});

test("two fingers zoom, and a double tap on open ground fits the pitch", async ({
  page,
}) => {
  await openScenario(page, "near-corner-blitz");
  const zoom = () =>
    page.evaluate(
      () =>
        (
          globalThis as unknown as {
            game: {
              scene: {
                getScene(k: string): { cameras: { main: { zoom: number } } };
              };
            };
          }
        ).game.scene.getScene("SandboxScene").cameras.main.zoom
    );
  const before = await zoom();
  const finger = await touches(page);
  await finger.spread({ x: 420, y: 200 }, 40, 140);
  expect(await zoom()).toBeGreaterThan(before * 2);

  await page.touchscreen.tap(420, 30 + 330);
  await page.touchscreen.tap(420, 30 + 330);
  await expect.poll(zoom).toBeCloseTo(before, 2);
});

test("End Turn ends the turn only after a hold", async ({ page }) => {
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
  await finger.hold(
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    900
  );
  await expect
    .poll(async () => {
      const snapshot = await app.bridge.snapshot();
      return snapshot.activeTeamId;
    })
    .not.toBe(first);
});

test("a pass aims on the first tap, keeps its aim across steps, and throws on Go", async ({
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

test("the coin toss, setup and kickoff all work by touch", async ({ page }) => {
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

test.describe("with the camera gliding", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });
  for (const viewport of [
    { width: 844, height: 390 },
    { width: 390, height: 844 },
  ]) {
    test(`a tapped player ends mid-screen with no button over them at ${String(viewport.width)}x${String(viewport.height)}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const app = await openScenario(page, "near-corner-blitz");
      const start = await app.pitch.squareOf("team1:0");
      await tapSquare(page, app, start);
      await expect(page.getByTestId("action-move")).toBeVisible();
      await app.pitch.waitForCameraToSettle();
      const spot = await app.pitch.viewportPoint(start);
      expect(spot.x).toBeGreaterThan(viewport.width / 3);
      expect(spot.x).toBeLessThan((viewport.width * 2) / 3);
      const hits = await page.evaluate(
        ({ x, y }) =>
          [y, y - 30].map(
            (at) => document.elementFromPoint(x, at)?.tagName ?? "nothing"
          ),
        spot
      );
      expect(hits).toEqual(["CANVAS", "CANVAS"]);
    });
  }
});
