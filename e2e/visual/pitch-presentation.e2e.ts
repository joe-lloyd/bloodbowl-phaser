import { fixtureValue } from "../../src/testing/fixtureValue";
import { test, expect } from "@playwright/test";
import { GameApp } from "../support/pages/game";
import { expectVisualCheckpoint } from "../support/visual";



test.describe("See the match @visual", () => {
  test("the pitch, dugouts, sidelines and players draw", async ({ page }) => {
    const app = new GameApp(page);

    await app.sandbox.open({ scenario: "basic-scrimmage", seed: 1 });

    const snapshot = await app.bridge.snapshot();
    expect(fixtureValue(fixtureValue(snapshot.teams[0]).players[0]).position).toEqual({ x: 9, y: 5 });
    expect(snapshot.ballPosition).toEqual({ x: 5, y: 5 });

    await expectVisualCheckpoint(page, "pitch-default-scrimmage", page, {
      clip: await app.pitch.pitchViewportRect(),
    });
  });
  test("the action menu draws over the pitch", async ({ page }) => {
    const app = new GameApp(page);
    await app.sandbox.open({ scenario: "basic-scrimmage", seed: 1 });
    await app.pitch.clickPlayer("team1:0");

    await expect(app.hud.actionMenu()).toBeVisible();
    const snapshot = await app.bridge.snapshot();
    await expect(app.hud.actionMenu()).toContainText(
      fixtureValue(fixtureValue(snapshot.teams[0]).players[0]).name
    );

    await expectVisualCheckpoint(page, "action-menu", app.hud.actionMenu());
  });
});
