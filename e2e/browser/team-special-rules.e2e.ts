import { test, expect } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 800 } });

test("Build a team: pick a League, an alignment and a Captain", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/build-team/new-team");
  const roster = page.getByRole("combobox", { name: "Roster", exact: true });
  const league = page.getByTestId("team-league");
  const rules = page.getByTestId("team-special-rules");

  await page.getByTestId("roster-choice-Norse").click();
  await page.getByRole("tab", { name: "Details", exact: true }).click();
  await expect(roster).toHaveValue("Norse");
  await expect(league).toHaveValue("Chaos Clash");
  await expect(rules).toHaveText("Favoured of Khorne");
  await league.selectOption("Old World Classic");
  await expect(rules).toHaveText("None");

  await roster.selectOption("Chaos Renegade");
  const favouredOf = page.getByTestId("team-favoured-of");
  await expect(favouredOf.locator("option")).toHaveText([
    "Khorne",
    "Nurgle",
    "Slaanesh",
    "Tzeentch",
    "Undivided",
  ]);
  await favouredOf.selectOption({ label: "Nurgle" });
  await expect(rules).toHaveText("Favoured of Nurgle");
  await page.screenshot({
    path: test.info().outputPath("favoured-of.png"),
  });

  await roster.selectOption("Human");
  await expect(rules).toHaveText("Team Captain");
  const hires = page
    .locator(".hud-slab")
    .filter({ has: page.getByRole("heading", { name: "AVAILABLE HIRES" }) });
  await page.getByRole("tab", { name: "Hire", exact: true }).click();
  await hires
    .getByRole("row")
    .filter({ hasText: "Human Blitzer" })
    .getByRole("button", { name: "HIRE" })
    .click();
  await hires
    .getByRole("row")
    .filter({ hasText: "Ogre" })
    .getByRole("button", { name: "HIRE" })
    .click();

  await page.getByRole("tab", { name: "Players", exact: true }).click();
  await page
    .locator('[data-testid^="roster-row-"]')
    .filter({ hasText: "Blitzer" })
    .getByTestId("player-menu")
    .click();
  await expect(page.getByTestId("choose-team-captain")).toHaveCount(1);
  await page.getByTestId("choose-team-captain").click();
  const badge = page.getByTestId("team-captain-badge");
  await expect(badge).toHaveText("Captain");
  await badge.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: test.info().outputPath("team-captain-builder.png"),
  });
});
