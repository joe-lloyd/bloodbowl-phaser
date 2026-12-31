import { expect, test, type Page } from "@playwright/test";
import { createComputerTeamFromTemplate } from "../../src/competition/computerTeamTemplates";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import type { Team } from "../../src/types/Team";
import { GameApp } from "../support/pages/game";
import { pickTeam } from "../support/teamSelect";

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  contextOptions: { reducedMotion: "no-preference" },
});

async function playCoinToss(page: Page) {
  const flip = page.getByRole("button", { name: "FLIP COIN" });
  await expect(flip).toBeVisible({ timeout: 20_000 });
  await flip.tap();
  const setup = page.getByRole("button", { name: "LOAD", exact: true });
  const receive = page.getByRole("button", { name: "RECEIVE", exact: true });
  await expect(receive.or(setup)).toBeVisible({ timeout: 20_000 });
  if (await receive.isVisible()) await receive.tap();
}

test("Street Bowl: give a player the free potion and reach setup against the computer", async ({ page }) => {
  const home: Team = createComputerTeamFromTemplate("human-reroll-mix-roster", {
    gameType: "street-bowl",
  });
  delete home.computerTemplateId;
  delete home.computerCoached;
  home.name = "Street Humans";
  await page.addInitScript((team) => {
    localStorage.setItem("bloodbowl_teams", JSON.stringify([team]));
  }, dehydrateTeam(home));
  await page.goto("/select-team?gameType=street-bowl");
  await pickTeam(page, "Home", /Street Humans/);
  await page.getByRole("radio", { name: /Versus computer/ }).tap();
  await pickTeam(page, "Computer", /Green Bay Smackers/);
  await page.getByRole("button", { name: /Start Game/ }).tap();
  await new GameApp(page).rollWeather();

  await page.getByRole("button", { name: "Human Lineman #1", exact: true }).tap();
  await playCoinToss(page);
  await page.getByRole("button", { name: "LOAD", exact: true }).tap({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "CONFIRM SETUP" })).toBeEnabled();
});
