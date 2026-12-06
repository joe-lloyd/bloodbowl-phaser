import { type Browser, type Page } from "@playwright/test";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { type Team } from "../../src/types/Team";
import { OnlinePage } from "../../e2e/support/pages/online";

export async function withTwoPages(
  browser: Browser,
  run: (first: Page, second: Page) => Promise<void>
): Promise<void> {
  const firstContext = await browser.newContext();
  const secondContext = await browser.newContext();
  try {
    await run(await firstContext.newPage(), await secondContext.newPage());
  } finally {
    await firstContext.close();
    await secondContext.close();
  }
}

export async function hostLobby(
  page: Page
): Promise<{ host: OnlinePage; code: string }> {
  await page.goto("/");
  const host = new OnlinePage(page);
  await host.signIn();
  return { host, code: await host.hostGame() };
}

export async function openSavedTeam(page: Page, team: Team): Promise<void> {
  await page.goto("/build-team");
  await page.evaluate((saved) => {
    localStorage.clear();
    localStorage.setItem("bloodbowl_teams", JSON.stringify([saved]));
  }, dehydrateTeam(team));
  await page.goto(`/build-team/${team.id}`);
}
