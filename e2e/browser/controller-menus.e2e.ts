import { test, expect } from "@playwright/test";
import { Pad } from "../support/pad";
import { GameApp } from "../support/pages/game";

test("Use the menus with a controller: pick a pitch from Play, go back, and change the sound", async ({ page }) => {
  const pad = await Pad.plugIn(page);
  const app = new GameApp(page);
  await app.menu.open();
  await pad.wake();
  await expect(page.locator("[data-pad-main] [data-pad-focus]")).toHaveCount(1);

  await pad.bumpTo("pitch-sevens");
  await pad.press("a");
  await expect(page).toHaveURL(/\/select-team/);
  await expect
    .poll(async () => {
      await pad.press("b");
      return page.getByTestId("pitch-sevens").isVisible();
    })
    .toBe(true);

  await page.getByRole("button", { name: "Settings" }).click();
  const master = page.getByLabel("Master", { exact: true });
  await expect(master).toBeVisible();
  const volume = Number(await master.inputValue());
  await pad.wake();
  await expect
    .poll(async () => {
      await pad.press("down");
      return master.getAttribute("data-pad-focus");
    })
    .toBe("");
  await pad.press("left");
  await expect.poll(async () => Number(await master.inputValue())).toBeCloseTo(volume - 0.05);
  await pad.pressWhile("b", master);
});
