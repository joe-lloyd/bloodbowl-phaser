import { expect, test } from "@playwright/test";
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
  await page.getByRole("tab", { name: "Hire", exact: true }).click();
  const cards = page.getByTestId("hire-card");
  await expect(cards.first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const ogre = cards.filter({ hasText: "Ogre" });
  await expect(ogre).toContainText("Not enough gold in the treasury.");
  await expect(ogre.getByRole("button", { name: "HIRE" })).toBeDisabled();
  await ogre.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("hire-cards.png") });

  await cards.filter({ hasText: "Lineman" }).getByRole("button", { name: "HIRE" }).click();
  await page.getByRole("tab", { name: "Players", exact: true }).click();
  await expect(rosterSlots).toHaveCount(before + 1);
});
