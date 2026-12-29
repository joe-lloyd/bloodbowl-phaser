import { expect, test } from "../support/padTest";
import { openSavedTeam } from "../../__tests__/utils/e2e-helpers";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { RosterName } from "../../src/types/Team";

test.use({ viewport: { width: 390, height: 844 } });

test("Build a team on a phone: hire from a card and see why a card is refused", async ({ page }) => {
  const team = createReadyMadeTeam(RosterName.HUMAN, "Altdorf Reavers", 0x8e1b1b);
  team.id = "hire-cards";
  team.treasury = 60_000;
  await openSavedTeam(page, team);

  const rosterCards = page.getByTestId("roster-cards");
  await expect(rosterCards).toBeVisible();
  const rosterSlots = rosterCards.locator("[data-slide-index]").filter({ hasNot: page.getByText("Empty slot") });
  const before = await rosterSlots.count();
  await page.getByLabel("Go to section").selectOption("Hire");
  const cards = page.getByTestId("hire-card");
  await expect(cards.first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const ogre = cards.filter({ hasText: "Ogre" });
  await expect(ogre).toContainText("80k short");
  await expect(ogre.getByRole("button", { name: "HIRE" })).toBeDisabled();
  await ogre.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("hire-cards.png") });

  await cards.filter({ hasText: "Lineman" }).getByRole("button", { name: "HIRE" }).click();
  await page.getByLabel("Go to section").selectOption("Players");
  await expect(rosterSlots).toHaveCount(before + 1);
});

test("Change both team colours and edit the logo from the roster", async ({ page }) => {
  const team = createReadyMadeTeam(RosterName.HUMAN, "Altdorf Reavers", 0x8e1b1b);
  await openSavedTeam(page, team);
  const jump = page.getByLabel("Go to section");
  await jump.selectOption("Details");
  const primary = page.getByRole("group", { name: "Primary colour" });
  await expect(primary.getByRole("button")).toHaveCount(42);
  await primary.getByRole("button", { name: "Rust" }).click();
  await page.getByTestId("color-slot-secondary").click();
  await page.getByLabel("Custom colour").fill("#012345");
  await page.getByRole("button", { name: "Swap", exact: true }).click();
  await expect(page.getByLabel("Custom colour")).toHaveValue("#7a3410");
  await page.screenshot({ path: test.info().outputPath("colours.png") });
  await page.getByRole("link", { name: "Edit team logo" }).click();
  await expect(page.getByRole("heading", { name: "Team logo" })).toBeInViewport();
  await page.getByRole("tab", { name: "Pattern" }).click();
  await page.getByRole("group", { name: "Pattern" }).getByRole("button").last().click();
  await expect(page.getByRole("button", { name: "Reset", exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("logo.png") });
});
