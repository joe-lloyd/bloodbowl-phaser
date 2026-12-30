import { test, expect } from "@playwright/test";
import { Pad } from "../support/pad";
import { GameApp } from "../support/pages/game";
import { seedAllRosters } from "../support/seedTeams";

test("Use the menus with a controller: pick a pitch, go back, close a dialog and change the sound", async ({ page }) => {
  const pad = await Pad.plugIn(page);
  const app = new GameApp(page);
  await app.menu.open();
  await pad.wake();
  await expect(page.locator("[data-pad-main] [data-pad-focus]")).toHaveCount(1);

  await pad.press("right");
  await expect(page.getByTestId("pitch-gutter-bowl")).toHaveAttribute("data-pad-focus", "");
  await pad.press("down");
  await expect(page.getByTestId("pitch-beach-bowl")).toHaveAttribute("data-pad-focus", "");
  await pad.press("up");
  await pad.press("left");
  await expect(page.getByTestId("pitch-sevens")).toHaveAttribute("data-pad-focus", "");

  await pad.pressWhile("a", page.getByTestId("pitch-sevens"));
  await expect(page).toHaveURL(/\/select-team/);
  await expect
    .poll(async () => {
      await pad.press("b");
      return page.getByTestId("pitch-sevens").isVisible();
    })
    .toBe(true);

  await pad.bumpTo("pitch-deathbowl");
  await pad.pressWhile("a", page.getByTestId("pitch-deathbowl"));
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

test("Pick a team with a controller and stay on its card", async ({ page }) => {
  const pad = await Pad.plugIn(page);
  await seedAllRosters(page);
  await page.goto("/");
  await pad.wake();
  await pad.bumpTo("pitch-sevens");
  await pad.pressWhile("a", page.getByTestId("pitch-sevens"));
  await expect(page).toHaveURL(/\/select-team/);
  await expect(page.locator("[data-pad-main] [data-pad-focus]")).toHaveCount(1);

  const home = page.getByRole("button", { name: /^Home:/ });
  await pad.bumpTo(home);
  const teams = page.getByRole("dialog");
  await pad.openWithA(teams);
  await pad.bumpTo(teams.getByRole("button", { name: /Bretonian/ }));
  await pad.pressWhile("a", teams);
  await expect(home).toContainText("Bretonian");
  await expect(home).toHaveAttribute("data-pad-focus", "");
});

test("Keep your place on a long page with a controller", async ({ page }) => {
  const pad = await Pad.plugIn(page);
  await page.goto("/build-team/new-team#secret");
  const last = page
    .getByRole("list", { name: "Playable secret rosters" })
    .getByRole("listitem")
    .last()
    .locator("[data-testid^='roster-choice-']");
  await last.scrollIntoViewIfNeeded();
  const scroller = page.getByTestId("menu-main");
  const scrolled = () => scroller.evaluate((node) => node.scrollTop);
  const place = await scrolled();
  expect(place).toBeGreaterThan(1000);
  const highlight = page.locator("[data-pad-focus]");

  await pad.wake();
  await expect(highlight).toBeInViewport();
  expect(await scrolled()).toBeCloseTo(place, -1);

  await scroller.evaluate((node) => { node.scrollTop = 0; });
  await pad.press("a");
  await expect(highlight).toBeInViewport();
  await expect(page).toHaveURL(/#secret$/);
  expect(await scrolled()).toBeLessThan(200);

  await last.scrollIntoViewIfNeeded();
  await pad.bumpTo(last);
  const picked = await scrolled();
  await pad.pressWhile("a", last);
  await expect(page).toHaveURL(/#hire$/);
  await expect
    .poll(async () => {
      await pad.press("b");
      return page.url();
    })
    .toMatch(/#secret$/);
  await expect.poll(scrolled).toBeCloseTo(picked, -1);
  await expect(highlight).toBeInViewport();
});
