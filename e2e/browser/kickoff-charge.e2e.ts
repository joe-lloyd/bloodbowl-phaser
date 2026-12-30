import { test, expect } from "@playwright/test";
import { kickTheBall } from "../support/kickoff";
import { GameApp } from "../support/pages/game";

test("Kick off: after a Charge! the lone charger acts, then the receiving team plays", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const app = new GameApp(page);
  await kickTheBall(app, "charge");
  await app.rollKickoff();
  const charge = page.getByRole("button", { name: /charge!/i });
  await expect(charge).toBeVisible({ timeout: 30_000 });

  await app.pitch.clickPlayer("team1:2");
  await expect(charge).toBeEnabled();
  await app.pitch.clickPlayer("team1:2");
  await expect(charge).toBeDisabled();
  await app.pitch.clickPlayer("team1:2");
  await expect(charge).toBeEnabled();
  await charge.click();
  await app.pitch.clickPlayer("team1:2");
  await expect(app.hud.actionMenu()).toBeVisible({ timeout: 10_000 });
  await app.hud.actionButton("move").click();
  const from = await app.pitch.squareOf("team1:2");
  const to = { x: from.x + 1, y: from.y };
  await app.pitch.clickSquare(to);
  await app.pitch.clickSquare(to);
  await expect.poll(() => app.pitch.squareOf("team1:2")).toEqual(to);
  await page.getByRole("button", { name: /end activation/i }).click();

  await expect
    .poll(
      async () => {
        const phase = await app.bridge.phase();
        return phase.phase;
      },
      { timeout: 20_000 }
    )
    .toBe("PLAY");
  await page.evaluate(() => globalThis.__rustMatch?.host.settled(false));
  await app.pitch.clickPlayer("team2:3");
  await expect(app.hud.actionButton("move")).toBeVisible({ timeout: 10_000 });
  await page.screenshot({
    path: `${process.env["SHOTS"] ?? test.info().outputDir}/charge-then-receiving-turn.png`,
  });
});
