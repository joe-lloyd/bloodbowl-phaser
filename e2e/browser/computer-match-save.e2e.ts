import { fixtureValue } from "../../src/testing/fixtureValue";
import { confirmPregame } from "../support/pregame";

import { test, expect, type Page } from "@playwright/test";
import { Pad } from "../support/pad";
import { GameApp } from "../support/pages/game";
import { pickTeam } from "../support/teamSelect";
import { seedAllRosters } from "../support/seedTeams";

const SAVE_KEY = "bloodbowl_local_match_save";

async function pressStart(page: Page) {
  await page.goto("/select-team");
  await pickTeam(page, "Home", /Human Founders/);
  await page.getByRole("radio", { name: /Versus computer/ }).click();
  await pickTeam(page, "Computer", /Green Bay Smackers/);
  await page.getByRole("button", { name: /Start Game/ }).click();
}

async function startComputerMatch(page: Page, app: GameApp) {
  page.on("dialog", (dialog) => void dialog.accept());
  await seedAllRosters(page);
  await pressStart(page);
  await app.bridge.waitForReady();
  await app.rollWeather(120_000);
  await confirmPregame(page);
  const flip = page.getByRole("button", { name: "FLIP COIN" });
  await flip.waitFor({ timeout: 15_000 });
  await flip.click();
}

async function waitForSave(page: Page) {
  const receive = page.getByRole("button", { name: /^RECEIVE$/ });
  await expect(async () => {
    if (await receive.count()) await receive.first().click({ timeout: 500 });

    const subPhase = await page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      return raw
        ? (JSON.parse(raw) as { snapshot?: { subPhase?: string } }).snapshot
            ?.subPhase
        : null;
    }, SAVE_KEY);
    expect(subPhase).toMatch(/^SETUP_/);
  }).toPass({ timeout: 60_000 });
}

async function isOnTop(page: Page, name: RegExp) {
  const item = page.getByRole("menuitem", { name });
  const box = fixtureValue((await item.boundingBox()));
  return item.evaluate(
    (element, point) =>
      element.contains(document.elementFromPoint(point.x, point.y)),
    { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  );
}

test("Save a match: save after the toss, resume, and abandon from the options menu", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const app = new GameApp(page);
  const pad = await Pad.plugIn(page);
  await startComputerMatch(page, app);
  await waitForSave(page);

  await page.reload();
  const options = page.getByRole("button", { name: /match options/i });
  await options.waitFor({ timeout: 120_000 });
  await expect(page.getByRole("button", { name: "FLIP COIN" })).toHaveCount(0);

  await pressStart(page);
  await pad.wake();
  await pad.pressWhile("b", page.getByRole("dialog", { name: "Replace the saved match?" }));
  await expect(page).toHaveURL(/\/select-team$/);

  await page.goto("/");
  const banner = page.getByTestId("resume-local-match");
  await expect(banner).toContainText("Resume match against the computer");
  await banner.click();
  await expect(page).toHaveURL(/\/play\/computer$/);
  await options.waitFor({ timeout: 120_000 });
  await expect(page.getByRole("button", { name: "FLIP COIN" })).toHaveCount(0);

  await options.click();
  await expect(page.getByRole("menu")).toBeVisible();

  await expect.poll(() => isOnTop(page, /return to main menu/i)).toBe(true);
  expect(await isOnTop(page, /abandon match/i)).toBe(true);

  await page.getByRole("menuitem", { name: /abandon match/i }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: /abandon match/i })
    .click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("resume-local-match")).toHaveCount(0);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)
  ).toBeNull();
});
