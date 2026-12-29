import { test, expect } from "@playwright/test";
import { Pad } from "../support/pad";
import { GameApp } from "../support/pages/game";

test("Use the menus with a controller: pick a pitch, go back, close a dialog and change the sound", async ({ page }) => {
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

  await pad.bumpTo("pitch-deathbowl");
  await pad.press("a");
  const rules = page.getByRole("dialog", { name: "Deathbowl rules" });
  await page.getByRole("button", { name: "Rules" }).click();
  await pad.wake();
  await pad.pressWhile("b", rules);
  await expect(page).toHaveURL(/\/deathbowl$/);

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
