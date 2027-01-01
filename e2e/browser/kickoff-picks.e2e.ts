import { expect, test, type Page } from "@playwright/test";
import { GameApp } from "../support/pages/game";
import type { Square } from "../support/pages/pitch";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const PICKS = [
  { event: "alert-defence", owner: "team1", title: "Alert Defence", forward: 1 },
  { event: "quick-snap", owner: "team2", title: "Quick Snap", forward: -1 },
] as const;

async function tap(page: Page, app: GameApp, square: Square): Promise<void> {
  await app.pitch.waitForCameraToSettle();
  const at = await app.pitch.viewportPoint(square);
  await page.touchscreen.tap(at.x, at.y);
}

for (const { event, owner, title, forward } of PICKS)
  test(`Kick off on a phone: ${title} says what to do until the last player has stepped`, async ({ page }) => {
    const app = new GameApp(page);
    await page.goto(`/kickoff-playground?event=sevens.${event}&kicking=team1&team1=Black+Orc&team2=Human&players=2`);
    await app.pitch.waitForCanvas();
    const steps = page.getByTestId("kickoff-todo");
    await expect(steps).toBeVisible({ timeout: 30_000 });
    const movers = [`${owner}:3`, `${owner}:4`];
    for (const [done, mover] of movers.entries()) {
      await tap(page, app, await app.pitch.squareOf(mover));
      await expect(page.getByText(`${String(done + 1)}/2 chosen`)).toBeVisible();
    }
    await page.getByRole("button", { name: `Start ${title}` }).tap();
    await expect(steps).toContainText("Choose each one, then a green square");
    await expect(page.getByRole("button", { name: "Change picks" })).toBeVisible();

    for (const mover of movers) {
      const from = await app.pitch.squareOf(mover);
      await tap(page, app, from);
      await expect.poll(() => app.bridge.pitchHighlights()).not.toEqual([]);
      await page.screenshot({ path: test.info().outputPath(`${event}-${mover.replace(":", "-")}.png`) });
      const to = { x: from.x + forward, y: from.y };
      await tap(page, app, to);
      await expect.poll(() => app.pitch.squareOf(mover)).toEqual(to);
      await expect.poll(() => app.bridge.pitchHighlights()).toEqual([]);
    }
    await expect(steps).toBeHidden();
  });
