import { test, expect } from "@playwright/test";
import { GameApp } from "../support/pages/game";

const LANDING = { x: 8, y: 5 };
const RECEIVER = { x: 15, y: 8 };

test("a planned turn keeps its route from the Jump through the throw", async ({ page }) => {
  const app = new GameApp(page);
  await app.sandbox.open({ scenario: "jump-then-pass", seed: 10 });
  await app.pitch.waitForCameraToSettle();
  await app.hud.declareAction("team1:0", "pass");
  await app.pitch.clickSquare({ x: 6, y: 5 });

  const jump = page.getByTestId("action-step-jump");
  await jump.click();
  await expect(jump).toHaveAttribute("data-active", "true");
  await app.pitch.hoverSquare(LANDING);
  await expect.poll(() => app.bridge.pitchLayers()).toContain("path_roll_label");
  await app.pitch.clickSquare(LANDING);
  await expect(page.getByTestId("action-plan")).toContainText("Jump 3+");

  await app.pitch.clickPath([{ x: 9, y: 5 }, { x: 10, y: 6 }, { x: 11, y: 6 }]);
  await expect(page.getByTestId("action-plan")).toContainText("Dodge 3+");
  await expect(page.getByTestId("action-plan")).toContainText("Rush 2");
  await expect(page.getByTestId("action-plan")).not.toContainText("Rush 2+");
  await expect(
    page.getByTestId("action-plan").getByRole("img", { name: "Sure Feet re-roll" })
  ).toBeVisible();

  await app.hud.selectActionStep("pass");
  await app.pitch.waitForCameraToSettle();
  await app.pitch.clickSquare(RECEIVER);
  await expect(page.getByTestId("action-plan")).toContainText("Short Pass 5+");
  await expect(page.getByTestId("action-plan")).toContainText("Catch 3+");
  const layers = await app.bridge.pitchLayers();
  expect(layers).toContain("path_line");
  expect(layers).toContain("pass_line");

  await page.getByTestId("action-plan-go").click();
  const corner = await app.pitch.viewportPoint({ x: 0, y: 0 });
  await page.mouse.move(corner.x - 40, corner.y - 90);
  expect(await app.bridge.pitchLayers()).toContain("path_line");
  await expect.poll(() => app.pitch.squareOf("team1:0"), { timeout: 30_000 }).toEqual({ x: 11, y: 6 });
  expect(await app.bridge.pitchLayers()).toContain("path_line");
  await expect
    .poll(
      async () => {
        const snapshot = await app.bridge.snapshot();
        return snapshot.ballPosition;
      },
      { timeout: 30_000 }
    )
    .toEqual(RECEIVER);
  await expect.poll(() => app.pitch.squareOf("team1:0")).toEqual({ x: 11, y: 6 });
  await expect.poll(() => app.bridge.pitchLayers()).not.toContain("path_line");
});
