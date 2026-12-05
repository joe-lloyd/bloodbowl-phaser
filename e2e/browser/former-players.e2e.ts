import { expect, type Page, test } from "@playwright/test";
import { dehydrateTeam } from "../../src/data/persistence/teamPersistence";
import { createReadyMadeTeam } from "../../src/simulation/lineups";
import { RosterName } from "../../src/types/Team";
import { fixtureValue } from "../../src/testing/fixtureValue";

async function openTeamWithLosses(page: Page) {
  const team = createReadyMadeTeam(RosterName.HUMAN, "Altdorf Reavers", 0x8e1b1b);
  team.id = "former-players";
  const [dead, fired] = team.players.splice(1, 2);
  team.departed = [
    { player: fixtureValue(fired), reason: "fired", at: Date.UTC(2026, 11, 4), refund: 50_000 },
    { player: fixtureValue(dead), reason: "died", at: Date.UTC(2026, 11, 3), opponent: "Skavenblight Scramblers" },
  ];
  team.playedGames = [{
    id: "old-game",
    playedAt: Date.UTC(2026, 10, 21),
    kind: "local",
    opponent: { name: "Karak Hammers", rosterName: RosterName.DWARF },
    score: { own: 1, opponent: 1 },
    outcome: "draw",
    players: [{ playerId: "former-players-early", name: "Fritz Adler", number: 9, touchdowns: 1, casualties: 0, completions: 0, interceptions: 0, mvp: false, injured: true }],
  }];
  await page.goto("/build-team");
  await page.evaluate((saved) => {
    localStorage.clear();
    localStorage.setItem("bloodbowl_teams", JSON.stringify([saved]));
  }, dehydrateTeam(team));
  await page.goto("/build-team/former-players");
}

for (const device of [
  { label: "desktop", viewport: { width: 1440, height: 900 } },
  { label: "phone", viewport: { width: 390, height: 844 } },
]) {
  test(`the Gone tab lists dead and fired players on a ${device.label}`, async ({ page }) => {
    await page.setViewportSize(device.viewport);
    await openTeamWithLosses(page);
    const gone = page.getByRole("tab", { name: "Gone 3" });
    await expect(gone).toBeVisible();
    await gone.click();
    const cards = page.getByTestId("former-player");
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(0)).toContainText("Killed vs Skavenblight Scramblers");
    await expect(cards.nth(1)).toContainText("50k back");
    await expect(cards.nth(2)).toContainText("Fritz Adler");
    await expect(cards.nth(2)).toContainText("Left");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByTestId("former-players").scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`${device.label}-gone.png`) });
    await page.getByRole("button", { name: "Died", exact: true }).click();
    await expect(cards).toHaveCount(1);
  });
}
